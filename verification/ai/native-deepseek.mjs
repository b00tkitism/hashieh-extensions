import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

import { candidates, checkedStatus, definition, readCredential, reserveRequest, withNativeAIFixture } from './native-ai-fixture.mjs';

const upstream = process.argv.includes('--upstream');
const candidate = candidates[upstream ? 'upgraded' : 'original'];
let phase = 'preflight';
const report = values => console.log(JSON.stringify({ phase, upstream, ...values }));

try {
  await withNativeAIFixture({ candidate, report }, async fixture => {
    Object.assign(process.env, fixture.environment);
    delete process.env.AFFINE_COPILOT_BYOK_KEYRING;
    const native = createRequire(import.meta.url)(candidate.binary);
    const runtime = new native.BackendRuntime(new native.ServerConfigHandle(fixture.configPath));
    try {
      phase = 'native-start';
      await runtime.start();
      await runtime.runMigrations();
      const health = await runtime.health();
      assert(health.started && health.databaseConnected);
      const policy = runtime.getByokPolicy();
      assert.equal(policy.customEndpointMode, 'enabled');
      assert.equal(policy.privateEndpointSupported, false);
      report({ passed: true, databaseConnected: true, actualNativeBinary: true, productionChanged: false });
      if (process.argv.includes('--setup-only')) return;
      const credential = await readCredential();
      const failures = [];
      for (const dialect of ['chat_completions', 'responses']) {
        for (const operation of ['chat', 'tool_calling', 'structured']) {
          phase = `${dialect}:${operation}`;
          const budget = reserveRequest();
          const result = await runtime.probeByokDraft({
            workspaceId: 'betteraffine-native-ai-qa', provider: 'openai', credential,
            definition: definition(dialect), checks: [{ modelId: 'deepseek-flash', operation }],
          });
          const status = checkedStatus(result);
          if (!status.passed) failures.push(phase);
          report({ ...status, liveProvider: true, actualNativeProbe: true,
            maxOutputTokens: 1024, reservedUpperBoundUSD: budget.reservedCents / 100 });
        }
      }
      phase = 'complete';
      report({ passed: failures.length === 0, failedChecks: failures, signedInApplicationQualified: false, productionChanged: false });
      if (failures.length) process.exitCode = 1;
    } finally {
      await runtime.stop();
    }
  });
} catch (error) {
  const code = typeof error?.code === 'string' && /^[A-Z_\d]+$/.test(error.code) ? error.code : 'PROBE_FAILURE';
  report({ passed: false, code, detailsSuppressed: true });
  process.exitCode = 1;
}
