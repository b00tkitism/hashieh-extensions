import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import semver from "semver";

// One copy of each of these runs in the app. SDK 1.0.0 promises a version in
// this range. A host outside it needs a new SDK version. check-upgrade.mjs
// compares them with the host, and the tests with the peers of @hashieh-ext/api.
const packages = {
  react: "^19.2.0",
  "react-dom": "^19.2.0",
  lit: "^3.3.0",
  "lit-html": "^3.3.0",
  "lit-element": "^4.2.0",
  "@lit/reactive-element": "^2.1.0",
  yjs: "^13.6.21",
  "@preact/signals-core": "^1.8.0",
  zod: "^3.25.76",
};
const directives = [
  "async-append",
  "async-replace",
  "cache",
  "choose",
  "class-map",
  "guard",
  "if-defined",
  "join",
  "keyed",
  "live",
  "map",
  "range",
  "ref",
  "repeat",
  "style-map",
  "template-content",
  "unsafe-html",
  "unsafe-mathml",
  "unsafe-svg",
  "until",
  "when",
];
const stable = [
  "react",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "react/compiler-runtime",
  "react-dom",
  "react-dom/client",
  "lit",
  "lit/decorators.js",
  "lit/directive.js",
  "lit/async-directive.js",
  "lit/directive-helpers.js",
  "lit/static-html.js",
  ...directives.map((name) => `lit/directives/${name}.js`),
  "yjs",
  "@preact/signals-core",
  "zod",
];
const internals = [
  "@toeverything/infra",
  "@blocksuite/affine/ext-loader",
  "@blocksuite/affine/std",
  "@blocksuite/affine/std/gfx",
  "@blocksuite/affine/std/inline",
  "@blocksuite/affine/store",
];
/** The npm package that a module belongs to. */
export const packageOf = (path) =>
  path
    .split("/")
    .slice(0, path.startsWith("@") ? 2 : 1)
    .join("/");

/**
 * Every module that a renderer takes from the app, with the versions SDK 1.0.0
 * supports. AFFiNE's own modules have "*": they change with the app, so the
 * internals tier limits them through `engines.affine`.
 * @type {Readonly<Record<string, string>>}
 */
export const sharedModules = Object.freeze({
  ...Object.fromEntries(
    stable.map((name) => [name, packages[packageOf(name)]]),
  ),
  ...Object.fromEntries(internals.map((name) => [name, "*"])),
});

// Lit republishes its own parts under several names. All of them are the same
// objects, and component libraries import from any of them.
function canonical(path) {
  if (
    /^(?:lit\/html|lit-html(?:\/is-server)?|lit-element(?:\/(?:index|lit-element))?|@lit\/reactive-element(?:\/css-tag)?)(?:\.js)?$/.test(
      path,
    )
  ) {
    return "lit";
  }
  if (
    /^(?:lit|lit-element|@lit\/reactive-element)\/decorators(?:\/(?!base\.)[\w-]+)?\.js$/.test(
      path,
    )
  ) {
    return "lit/decorators.js";
  }
  return path
    .replace(/^lit-html\/static\.js$/, "lit/static-html.js")
    .replace(/^lit-html\/(?=.*directive)/, "lit/");
}

/**
 * The version of a package that a file in this folder would load. Nothing is
 * installed in a new plugin, because the app supplies the code.
 */
export function installedVersion(name, from) {
  for (let dir = from; ; dir = dirname(dir)) {
    try {
      const file = join(dir, "node_modules", name, "package.json");
      return JSON.parse(readFileSync(file, "utf8")).version;
    } catch (error) {
      if (!["ENOENT", "ENOTDIR"].includes(error.code)) {
        throw error;
      }
    }
    if (dir === dirname(dir)) {
      return undefined;
    }
  }
}

/**
 * Decide where a renderer's import comes from. Returns the shared module, or
 * nothing when the author's own copy belongs in the bundle.
 */
export function resolveShared(path, { tier, resolveDir }) {
  const name = packageOf(path);
  // The same classes as the app's Zod, also in an installed Zod 4.
  if (path === "zod/v3") {
    return { path: "zod" };
  }
  // Zod schemas never cross the API, so a copy of Zod 4 is harmless.
  if (name === "zod" && path !== "zod") {
    return undefined;
  }
  const module = canonical(path);
  if (!Object.hasOwn(sharedModules, module)) {
    const available = Object.keys(sharedModules).filter(
      (key) => tier === "internals" || !internals.includes(key),
    );
    throw Error(
      `Unlisted shared module: ${path}. The app supplies this package, so a plugin can import only: ${available.join(", ")}. See docs/shared-modules.md in the SDK.`,
    );
  }
  if (internals.includes(module)) {
    if (tier === "stable") {
      throw Error(`Internals tier required: ${path}`);
    }
    return { path: module };
  }
  const version = installedVersion(name, resolveDir);
  if (!version) {
    return { path: module };
  }
  const range = packages[name];
  const promised = semver.minVersion(range);
  if (semver.major(version) !== promised.major) {
    if (name === "zod" && /[\\/]node_modules[\\/]/.test(resolveDir + "/")) {
      return undefined;
    }
    throw Error(
      `${name} ${version} is installed, but the app runs ${name} ${range}. Install ${name}@${range}${
        name === "zod"
          ? ', or import "zod/v4" to bundle your own copy'
          : ". A plugin cannot bring its own copy"
      }. See docs/shared-modules.md in the SDK.`,
    );
  }
  return {
    path: module,
    warnings:
      semver.minor(version) > promised.minor
        ? [
            {
              text: `${name} ${version} is installed, but SDK 1.0.0 promises only ${name} ${promised}. Check ctx.env.modules before using anything newer.`,
            },
          ]
        : [],
  };
}

/** Compare the versions a host runs with what the SDK promises. */
export function checkHostModules(versions) {
  const problems = [];
  for (const [name, range] of Object.entries(sharedModules)) {
    const version = versions[name];
    if (!version) {
      problems.push(`Shared module mismatch: ${name} is missing in the host`);
    } else if (!semver.satisfies(version, range)) {
      problems.push(
        `The host runs ${name} ${version}, but SDK 1.0.0 promises ${range}. Stable plugins can break, so this needs a new SDK version.`,
      );
    }
  }
  for (const name of Object.keys(versions)) {
    if (!Object.hasOwn(sharedModules, name)) {
      problems.push(`Shared module mismatch: ${name} is missing in the SDK`);
    }
  }
  return problems;
}
