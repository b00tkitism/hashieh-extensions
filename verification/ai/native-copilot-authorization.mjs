import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { candidates, privateRoot, withNativeAIFixture } from './native-ai-fixture.mjs';

let phase = 'preflight';
const report = values => console.log(JSON.stringify({ phase, ...values }));
const ledgerPath = join(privateRoot, 'deepseek-budget.json');
const budgetBefore = await readFile(ledgerPath);

try {
  await withNativeAIFixture({ normal: true, report }, async fixture => {
    Object.assign(process.env, fixture.environment);
    delete process.env.AFFINE_COPILOT_BYOK_KEYRING;
    const require = createRequire(join(candidates.original.root, 'package.json'));
    const native = require(candidates.original.binary);
    const { PrismaClient } = require('@prisma/client');
    const database = new PrismaClient({ log: [], errorFormat: 'minimal' });
    const runtime = new native.BackendRuntime(new native.ServerConfigHandle(fixture.configPath));
    try {
      phase = 'normal-runtime';
      await runtime.start();
      await runtime.runMigrations();
      await runtime.activateWorkspaceLifecycleV1();
      const user = await database.user.create({ data: {
        name: 'Authorization QA', email: `authorization-${randomUUID()}@example.invalid`,
      } });
      const workspace = await database.workspace.create({ data: {
        name: 'Authorization QA', enableDocEmbedding: false,
        accessPolicy: { create: { visibility: 'private' } },
        members: { create: { userId: user.id, role: 'owner', state: 'active' } },
      } });
      phase = 'entitlement-preflight';
      const policy = runtime.getByokPolicy();
      assert.equal(policy.enabled, true);
      assert.equal(policy.customEndpointMode, 'enabled');
      assert.equal(await database.entitlement.count(), 0);
      const entitlement = await runtime.getByokEntitlementV1(workspace.id, user.id);
      assert.deepEqual(entitlement, { server: false, local: false });
      assert.deepEqual(await readFile(ledgerPath), budgetBefore);
      report({ passed: true, byokConfigurationEnabled: true, workspaceOwnedByQaUser: true,
        serverByokEntitled: false, localByokEntitled: false, grantedEntitlements: 0,
        providerKeyRead: false, modelInvoked: false, budgetUnchanged: true,
        signedInExecutionReady: false, productionChanged: false });
    } finally {
      await runtime.stop();
      await database.$disconnect();
    }
  });
} catch (error) {
  const code = typeof error?.code === 'string' && /^[A-Z_\d]+$/.test(error.code) ? error.code : 'PROBE_FAILURE';
  report({ passed: false, code, detailsSuppressed: true });
  process.exitCode = 1;
}
