import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile, rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { installPrivateFailureHandler } from './production-test-errors.mjs';

installPrivateFailureHandler('production-account');

assert.equal(process.env.BA_ALLOW_PRODUCTION_ACCOUNT_CREATE, '1');
process.umask(0o077);

const origin = 'https://notes.hexaops.ir';
const directory =
  '/home/null/.local/state/betteraffine/production-test-account';
const accountFile = join(directory, 'account.json');
const sessionFile = join(directory, 'session.json');
await mkdir(directory, { recursive: true, mode: 0o700 });
const directoryStat = await lstat(directory);
assert(directoryStat.isDirectory() && !directoryStat.isSymbolicLink());
assert.equal(directoryStat.uid, process.getuid());
assert.equal(directoryStat.mode & 0o777, 0o700);

async function writePrivate(path, value) {
  const file = await open(path, 'wx', 0o600);
  try {
    await file.writeFile(JSON.stringify(value, null, 2) + '\n');
    await file.sync();
  } finally {
    await file.close();
  }
}

async function readPrivate(path) {
  const metadata = await lstat(path);
  assert(metadata.isFile() && !metadata.isSymbolicLink());
  assert.equal(metadata.uid, process.getuid());
  assert.equal(metadata.mode & 0o777, 0o600);
  return JSON.parse(await readFile(path, 'utf8'));
}

let account;
try {
  account = await readPrivate(accountFile);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  account = {
    origin,
    id: randomUUID(),
    email: `betteraffine-qa-${randomBytes(8).toString('hex')}@example.invalid`,
    name: 'BetterAFFiNE production QA',
    password: randomBytes(32).toString('base64url'),
    createdFor: 'User-authorized isolated production testing',
    preparedAt: new Date().toISOString(),
  };
  await writePrivate(accountFile, account);
}
assert.equal(account.origin, origin);
assert.match(account.email, /^betteraffine-qa-[a-f0-9]{16}@example\.invalid$/);
assert.equal(account.name, 'BetterAFFiNE production QA');
assert.equal(account.password.length, 43);

const provisioning = String.raw`
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire('/app/package.json');
const { PrismaClient } = require('@prisma/client');
const { hash, verify } = require('@node-rs/argon2');
let input = '';
for await (const chunk of process.stdin) input += chunk;
const account = JSON.parse(input);
assert.equal(account.origin, 'https://notes.hexaops.ir');
assert.match(account.id, /^[a-f0-9-]{36}$/);
assert.match(account.email, /^betteraffine-qa-[a-f0-9]{16}@example\.invalid$/);
assert.equal(account.name, 'BetterAFFiNE production QA');
assert.equal(account.password.length, 43);
const database = new PrismaClient({ log: [] });
try {
  const password = await hash(account.password);
  const result = await database.$transaction(async transaction => {
    const matches = await transaction.user.findMany({
      where: { OR: [{ id: account.id }, { email: { equals: account.email, mode: 'insensitive' } }] },
    });
    let user;
    if (matches.length) {
      assert.equal(matches.length, 1);
      user = matches[0];
      assert.equal(user.id, account.id);
      assert.equal(user.email, account.email);
      assert.equal(user.name, account.name);
      assert(user.password && await verify(user.password, account.password));
    } else {
      user = await transaction.user.create({ data: {
        id: account.id,
        email: account.email,
        name: account.name,
        password,
        registered: true,
      } });
    }
    assert.equal(user.disabled, false);
    assert.equal(user.emailVerifiedAt, null);
    const featureCount = await transaction.userFeature.count({ where: { userId: user.id } });
    const workspaceCount = await transaction.workspaceMember.count({ where: { userId: user.id } });
    assert.equal(featureCount, 0);
    assert.equal(workspaceCount, 0);
    return { id: user.id, created: matches.length === 0, emailVerified: false, featureCount, workspaceCount };
  }, { isolationLevel: 'Serializable', timeout: 10000 });
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(JSON.stringify({ operation: 'provision-isolated-qa-user', errorType: error.name, code: error.code }));
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
`;

const quote = value => `'${value.replaceAll("'", "'\\''")}'`;
const provisioned = await new Promise((resolve, reject) => {
  const command = `sudo docker exec -i hashieh_affine node --input-type=module -e ${quote(provisioning)}`;
  const child = spawn(
    'ssh',
    [
      '-o',
      'BatchMode=yes',
      '-o',
      'ConnectTimeout=10',
      'debian@172.20.1.120',
      command,
    ],
    {
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 45000,
    }
  );
  let output = '';
  let diagnostics = '';
  child.stdout.on('data', chunk => {
    output += chunk;
  });
  child.stderr.on('data', chunk => {
    diagnostics += chunk;
  });
  child.on('error', reject);
  child.stdin.on('error', reject);
  child.on('close', code => {
    if (code !== 0) {
      reject(
        new Error(
          `Account provisioning exited ${code}; diagnostics withheld (${diagnostics.length} bytes)`
        )
      );
      return;
    }
    try {
      resolve(JSON.parse(output));
    } catch {
      reject(new Error('Invalid provisioning receipt'));
    }
  });
  child.stdin.end(JSON.stringify(account));
});
assert.equal(provisioned.id, account.id);
console.log(
  JSON.stringify({
    operation: 'dedicated-production-account',
    ...provisioned,
    email: account.email,
    provisioning: 'authorized single-user database transaction',
    credentialsFile: accountFile,
  })
);

const { request } = createRequire('/dev/shm/ba-ai/affine/package.json')(
  'playwright'
);
const client = await request.newContext({ baseURL: origin, timeout: 30000 });
try {
  const response = await client.post('/api/auth/sign-in', {
    data: { email: account.email, password: account.password },
    maxRedirects: 0,
  });
  console.log(
    JSON.stringify({
      operation: 'normal-password-sign-in',
      status: response.status(),
    })
  );
  assert.equal(response.status(), 200);
  const identity = await response.json();
  assert.equal(identity.id, account.id);
  assert.equal(identity.email, account.email);
  assert.equal(identity.disabled, false);
  const sessionResponse = await client.get('/api/auth/session', {
    maxRedirects: 0,
  });
  assert.equal(sessionResponse.status(), 200);
  const session = await sessionResponse.json();
  assert.equal(session.user?.id, account.id);
  const temporary = `${sessionFile}.${randomUUID()}.tmp`;
  await writePrivate(temporary, await client.storageState());
  await rename(temporary, sessionFile);
  await readPrivate(sessionFile);
  console.log(
    JSON.stringify({
      operation: 'authenticated-session',
      userId: session.user.id,
      emailVerified: session.user.emailVerified,
      sessionFile,
      secretFileMode: '0600',
      directoryMode: '0700',
    })
  );
  const capabilities = await client.get('/api/copilot/plugins/capabilities', {
    maxRedirects: 0,
  });
  const contentType = capabilities.headers()['content-type'] ?? '';
  console.log(
    JSON.stringify({
      operation: 'authenticated-plugin-capability-route',
      status: capabilities.status(),
      contentType,
      htmlFallback: contentType.includes('text/html'),
    })
  );
} finally {
  await client.dispose();
}
