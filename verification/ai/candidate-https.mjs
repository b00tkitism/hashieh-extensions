import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

export async function createCandidateTls(directory) {
  const metadata = await stat(directory);
  assert(metadata.isDirectory());
  assert.equal(metadata.uid, process.getuid());
  assert.equal(metadata.mode & 0o777, 0o700);
  const temporary = await mkdtemp(join(directory, 'browser-tls-'));
  const close = () => rm(temporary, { recursive: true, force: true });
  try {
    const certificate = join(temporary, 'localhost.crt');
    const privateKey = join(temporary, 'localhost.key');
    execFileSync('openssl', [
      'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
      '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost,IP:127.0.0.1',
      '-keyout', privateKey, '-out', certificate,
    ], { stdio: 'ignore', timeout: 15000 });
    const cert = await readFile(certificate);
    const key = await readFile(privateKey);
    const publicKey = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
    const pin = createHash('sha256').update(publicKey).digest('base64');
    return { cert, key, browserArgs: [`--ignore-certificate-errors-spki-list=${pin}`], close };
  } catch (error) {
    await close();
    throw error;
  }
}
