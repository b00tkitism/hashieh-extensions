import assert from 'node:assert/strict';
import test from 'node:test';

import { assessNativeBaseline } from './native-baseline.mjs';

const claims = {
  scope: { kind: 'instance_default' },
  rights: { copilotByok: true, commercial: false, unlimitedCopilot: false },
  limits: { seatLimit: 10, storageQuotaBytes: 107374182400, blobLimitBytes: 104857600, historyPeriodSeconds: 2592000 },
};
const baseline = {
  valid: true, status: 'active', plan: 'selfhost_free', flags: { ...claims.rights },
  quota: { seatLimit: 10, storageQuota: 107374182400, blobLimit: 104857600, historyPeriod: 2592000 },
};
const native = result => ({ resolveEntitlementV1: () => structuredClone(result) });

test('baseline qualification uses only the ordinary self-hosted default resolution', () => {
  const now = '2026-12-22T00:00:00.000Z';
  const result = assessNativeBaseline({ resolveEntitlementV1(input) {
    assert.deepEqual(input, { deploymentType: 'selfhosted', targetType: 'workspace', now });
    return structuredClone(baseline);
  } }, claims, now);
  assert.equal(result.ready, true);
  assert.equal(result.commercialVerificationKeyPresent, false);
  assert.equal(result.liveAiAndPluginE2EPassed, false);
});

test('missing official verification input prevents native qualification', () => {
  assert.deepEqual(assessNativeBaseline(native({ valid: false, errorCode: 'invalid_public_key' }), claims), {
    ready: false, reason: 'official-community-verification-input-missing-or-invalid',
  });
});

test('malformed, failed and contradictory validity results fail closed', () => {
  for (const result of [null, {}, { valid: 'true' }, { ...baseline, errorCode: 'unexpected-sensitive-error' }]) {
    assert.equal(assessNativeBaseline(native(result), claims).ready, false);
  }
  assert.equal(assessNativeBaseline({}, claims).reason, 'entitlement-api-missing');
  assert.deepEqual(assessNativeBaseline({ resolveEntitlementV1() { throw new Error('private diagnostic'); } }, claims), {
    ready: false, reason: 'community-baseline-resolution-failed',
  });
});

test('all declared nonzero community quotas must match the runtime', () => {
  for (const field of Object.keys(baseline.quota)) {
    for (const value of [0, -1, null, '10', Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
      const actual = structuredClone(baseline);
      actual.quota[field] = value;
      assert.equal(assessNativeBaseline(native(actual), claims).reason, 'community-baseline-quota-mismatch');
    }
  }
  const invalid = structuredClone(claims);
  invalid.limits.seatLimit = 0;
  assert.equal(assessNativeBaseline(native(baseline), invalid).ready, false);
});

test('a valid flag alone does not accept a wrong plan or inactive baseline', () => {
  for (const fields of [{ status: 'needs_reupload' }, { status: undefined }, { plan: 'selfhost_team' }, { plan: undefined }]) {
    assert.equal(assessNativeBaseline(native({ ...baseline, ...fields }), claims).reason, 'community-baseline-state-mismatch');
  }
});

test('BYOK and the other declared rights must match exactly', () => {
  for (const field of Object.keys(claims.rights)) {
    for (const value of [undefined, 'true', !claims.rights[field]]) {
      const actual = structuredClone(baseline);
      actual.flags[field] = value;
      assert.equal(assessNativeBaseline(native(actual), claims).reason, 'community-baseline-rights-mismatch');
    }
  }
});

test('an incompatible default declaration cannot qualify the AI candidate', () => {
  for (const declaration of [null, {}, { ...claims, scope: { kind: 'workspace' } },
    { ...claims, rights: { ...claims.rights, copilotByok: false } }]) {
    assert.equal(assessNativeBaseline(native(baseline), declaration).reason, 'community-baseline-declaration-incompatible');
  }
});

test('public-key contents never appear in qualification output', () => {
  const marker = 'public-test-material-not-a-license';
  const result = assessNativeBaseline({ ...native(baseline), AFFINE_PRO_PUBLIC_KEY: marker }, claims);
  assert.equal(result.commercialVerificationKeyPresent, true);
  assert(!JSON.stringify(result).includes(marker));
});
