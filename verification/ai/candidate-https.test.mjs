import assert from 'node:assert/strict';
import { createHash, X509Certificate } from 'node:crypto';
import { chmod, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { get } from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { openCandidateFrontend } from './candidate-byok-browser.mjs';
import { createCandidateTls } from './candidate-https.mjs';

const require = createRequire('/dev/shm/ba-ai/affine/package.json');
const { chromium } = require('playwright');

test('localhost certificate uses only a disposable browser SPKI trust exception', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'betteraffine-tls-test-'));
  let tls;
  try {
    tls = await createCandidateTls(directory);
    const certificate = new X509Certificate(tls.cert);
    assert.equal(certificate.checkHost('localhost'), 'localhost');
    assert.equal(certificate.checkIP('127.0.0.1'), '127.0.0.1');
    assert.equal(tls.browserArgs.length, 1);
    assert.match(tls.browserArgs[0], /^--ignore-certificate-errors-spki-list=[A-Za-z0-9+/]{43}=$/);
    await tls.close();
    assert.deepEqual(await readdir(directory), []);
    await chmod(directory, 0o755);
    await assert.rejects(createCandidateTls(directory));
  } finally {
    await tls?.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('HTTPS frontend serves actual digest-checked plugins and proxies backend traffic', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'betteraffine-frontend-test-'));
  const requests = [];
  const backend = createServer((request, response) => {
    requests.push(request.url);
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ harnessRelay: true }));
  });
  await new Promise(resolve => backend.listen(0, '127.0.0.1', resolve));
  let frontend;
  let browser;
  try {
    frontend = await openCandidateFrontend(`http://127.0.0.1:${backend.address().port}`, { directory, https: true });
    const tlsError = await new Promise(resolve => {
      const request = get(frontend.origin, response => { response.resume(); resolve(null); });
      request.once('error', error => resolve(error.code));
    });
    assert.equal(tlsError, 'DEPTH_ZERO_SELF_SIGNED_CERT');
    browser = await chromium.launch({ args: frontend.browserArgs });
    const page = await browser.newPage();
    const response = await page.goto(`${frontend.origin}/qa-plugins/index.json`);
    assert.equal(response.status(), 200);
    const entries = await response.json();
    const entry = entries.find(entry => entry.id === 'ir.abnoos.block-index');
    assert(entry);
    assert.equal(await page.evaluate(() => isSecureContext), true);
    const results = await page.evaluate(async entry => {
      const asset = await fetch(`/qa-plugins/${entry.id}/dist/renderer.js?sha256=${entry.files['dist/renderer.js']}`);
      const source = await asset.text();
      const missing = await fetch('/qa-plugins/nonexistent');
      const backend = await fetch('/graphql', { method: 'POST', body: '{}' });
      return { source, missingStatus: missing.status, backend: await backend.json() };
    }, entry);
    assert.equal(createHash('sha256').update(results.source).digest('hex'), entry.files['dist/renderer.js']);
    assert.equal(results.missingStatus, 404);
    assert.deepEqual(results.backend, { harnessRelay: true });
    assert.deepEqual(requests, ['/graphql']);
    assert.deepEqual(entries, JSON.parse(await readFile('/dev/shm/ba-ai/extensions/catalog/index.json', 'utf8')));
  } finally {
    await browser?.close();
    await frontend?.close();
    await new Promise(resolve => backend.close(resolve));
    assert.deepEqual(await readdir(directory), []);
    await rm(directory, { recursive: true, force: true });
  }
});
