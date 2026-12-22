import { constants } from 'node:fs';
import { open, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

async function readPublicInput(path, name) {
  if (!path) throw new Error(`${name}-input-missing`);
  let handle;
  try {
    handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const metadata = await handle.stat();
    if (!metadata.isFile() || metadata.uid !== process.getuid() || (metadata.mode & 0o777) !== 0o600) {
      throw new Error('Invalid file');
    }
    const buffer = Buffer.alloc(65537);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > 65536) throw new Error('Oversized file');
    const value = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead)).trim();
    if (!value || value.includes('\0')) throw new Error('Invalid value');
    return value;
  } catch {
    throw new Error(`${name}-input-invalid`);
  } finally {
    await handle?.close();
  }
}

export async function stageNativeBuildInputs(directory, environment = process.env) {
  const metadata = await stat(directory);
  if (!metadata.isDirectory() || metadata.uid !== process.getuid() || (metadata.mode & 0o777) !== 0o700) {
    throw new Error('build-input-directory-invalid');
  }
  const community = await readPublicInput(environment.BA_NATIVE_COMMUNITY_KEY_FILE, 'community-key');
  const commercial = environment.BA_NATIVE_COMMERCIAL_KEY_FILE
    ? await readPublicInput(environment.BA_NATIVE_COMMERCIAL_KEY_FILE, 'commercial-key') : null;
  await writeFile(join(directory, 'community-public-key'), community, { mode: 0o600, flag: 'wx' });
  if (commercial !== null) {
    await writeFile(join(directory, 'commercial-public-key'), commercial, { mode: 0o600, flag: 'wx' });
  }
  return { communityInputStaged: true, commercialInputStaged: commercial !== null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) throw new Error('build-input-arguments-invalid');
    const result = await stageNativeBuildInputs(resolve(process.argv[2]));
    process.stdout.write(JSON.stringify({ phase: 'native-build-inputs', ...result }) + '\n');
  } catch (error) {
    const reason = /^(community-key|commercial-key)-input-(missing|invalid)$|^build-input-(arguments|directory)-invalid$/.test(error?.message ?? '')
      ? error.message : 'build-input-staging-failed';
    process.stderr.write(JSON.stringify({ phase: 'native-build-inputs', ready: false, reason, detailsSuppressed: true }) + '\n');
    process.exitCode = 1;
  }
}
