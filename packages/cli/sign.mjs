// Publisher signatures. The private key stays with its author: these commands
// read it from the file that is named, and never copy, print or keep it.
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { statSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import {
  encodeCatalog,
  limits,
  readBounded,
  readIndexedPackage,
  releasesOf,
  signedMessage,
} from "./catalog.mjs";
import { publishOutput } from "./output.mjs";

const passphrase = () => process.env.HASHIEH_PLUGIN_KEY_PASSPHRASE;

/** The raw public key in base64, as `publisherKey` in a manifest has it. */
export function publisherKey(key) {
  const { x } = createPublicKey(key).export({ format: "jwk" });
  return Buffer.from(x, "base64url").toString("base64");
}

function readKey(file) {
  let key;
  try {
    key = createPrivateKey({
      key: readBounded(file, 64 * 1024),
      passphrase: passphrase(),
    });
  } catch (error) {
    // The message must not quote anything from the file.
    throw Error(
      `Cannot read a private key from ${file}. Set HASHIEH_PLUGIN_KEY_PASSPHRASE if it has a passphrase (${error.code ?? "unreadable"})`,
    );
  }
  if (key.asymmetricKeyType !== "ed25519") {
    throw Error(`${file} is not an Ed25519 private key`);
  }
  return key;
}

/** Write a new private key that only its owner can read. */
export async function generateKey(file) {
  const { privateKey } = generateKeyPairSync("ed25519");
  const secret = passphrase();
  const pem = privateKey.export({
    type: "pkcs8",
    format: "pem",
    ...(secret && { cipher: "aes-256-cbc", passphrase: secret }),
  });
  // Never replace a key: nothing could restore it.
  await writeFile(file, pem, { flag: "wx", mode: 0o600 });
  console.log(`Wrote the private key to ${file}. Keep it out of repositories.`);
  console.log(
    `Add this to affine-plugin.json:\n  "publisherKey": "${publisherKey(privateKey)}"`,
  );
}

function catalogFolder(path) {
  if (basename(path) === "index.json") {
    return dirname(path);
  }
  if (!statSync(join(path, "index.json"), { throwIfNoEntry: false })) {
    throw Error(
      `${path} is not a catalog. Build one with hashieh-plugin catalog first`,
    );
  }
  return path;
}

async function signCatalog(root, key, signal) {
  const own = publisherKey(key);
  const signRelease = (manifest, release) => {
    if (manifest.publisherKey !== own) {
      return false;
    }
    const { id, version } = manifest;
    release.signature = sign(
      null,
      signedMessage(id, version, release.files),
      key,
    ).toString("base64");
    console.log(`Signed ${id} ${version}`);
    return true;
  };
  await publishOutput(
    root,
    async (stage) => {
      const index = join(root, "index.json");
      const entries = JSON.parse(readBounded(index, limits.index));
      if (!Array.isArray(entries)) {
        throw Error(`Expected a plugin catalog: ${index}`);
      }
      let signed = 0;
      for (const entry of entries) {
        // Check the files before signing them. Old signatures are replaced,
        // so they do not have to match any more.
        const unsigned = (release) => ({ ...release, signature: undefined });
        const { manifest, releases } = readIndexedPackage(root, {
          ...unsigned(entry),
          releases: entry.releases && releasesOf(entry).map(unsigned),
        });
        signed += signRelease(manifest, entry);
        releases.forEach((release, i) => {
          signed += signRelease(release.manifest, entry.releases[i]);
        });
      }
      if (!signed) {
        throw Error(
          `Nothing to sign: no plugin in ${root} declares "publisherKey": "${own}". Add it to affine-plugin.json and build the catalog again`,
        );
      }
      await writeFile(join(stage, "index.json"), encodeCatalog(entries, true));
      // Renaming over the index keeps one readable at every moment.
      return { next: [], replace: [], commit: "index.json" };
    },
    { signal },
  );
}

export async function signCatalogs(paths, { key, signal }) {
  const privateKey = readKey(resolve(key));
  for (const path of paths) {
    await signCatalog(catalogFolder(resolve(path)), privateKey, signal);
  }
}
