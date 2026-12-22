import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function assessNativeBaseline(native, claims, now = new Date().toISOString()) {
  if (typeof native?.resolveEntitlementV1 !== 'function') {
    return { ready: false, reason: 'entitlement-api-missing' };
  }
  if (claims?.scope?.kind !== 'instance_default' || claims.rights?.copilotByok !== true) {
    return { ready: false, reason: 'community-baseline-declaration-incompatible' };
  }
  let entitlement;
  try {
    entitlement = native.resolveEntitlementV1({ deploymentType: 'selfhosted', targetType: 'workspace', now });
  } catch {
    return { ready: false, reason: 'community-baseline-resolution-failed' };
  }
  if (entitlement?.valid !== true || entitlement.errorCode != null) {
    return { ready: false, reason: entitlement?.errorCode === 'invalid_public_key'
      ? 'official-community-verification-input-missing-or-invalid' : 'community-baseline-invalid' };
  }
  if (entitlement.status !== 'active' || entitlement.plan !== 'selfhost_free') {
    return { ready: false, reason: 'community-baseline-state-mismatch' };
  }
  for (const [resultField, declaredField] of [
    ['seatLimit', 'seatLimit'], ['storageQuota', 'storageQuotaBytes'],
    ['blobLimit', 'blobLimitBytes'], ['historyPeriod', 'historyPeriodSeconds'],
  ]) {
    const expected = claims.limits?.[declaredField];
    if (!Number.isSafeInteger(expected) || expected <= 0 || entitlement.quota?.[resultField] !== expected) {
      return { ready: false, reason: 'community-baseline-quota-mismatch' };
    }
  }
  for (const field of ['copilotByok', 'commercial', 'unlimitedCopilot']) {
    if (typeof claims.rights[field] !== 'boolean' || entitlement.flags?.[field] !== claims.rights[field]) {
      return { ready: false, reason: 'community-baseline-rights-mismatch' };
    }
  }
  return { ready: true, reason: null, baselineValid: true, byokAllowed: true,
    declaredQuotasMatch: true, commercialVerificationKeyPresent: typeof native.AFFINE_PRO_PUBLIC_KEY === 'string'
      && native.AFFINE_PRO_PUBLIC_KEY.trim().length > 0, liveAiAndPluginE2EPassed: false };
}

export async function inspectNativeBaseline(root, binary) {
  const claims = JSON.parse(await readFile(resolve(root, 'packages/backend/native/src/default-selfhost-10s-100g.license.json'), 'utf8')).claims;
  const filename = resolve(binary);
  const digest = createHash('sha256').update(await readFile(filename)).digest('hex');
  const native = createRequire(import.meta.url)(filename);
  return { nativeSha256: digest, ...assessNativeBaseline(native, claims) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 4) throw new Error('Invalid arguments');
    const result = await inspectNativeBaseline(process.argv[2], process.argv[3]);
    process.stdout.write(JSON.stringify({ phase: 'native-community-baseline', ...result }) + '\n');
    if (!result.ready) process.exitCode = 1;
  } catch {
    process.stderr.write(JSON.stringify({ phase: 'native-community-baseline', ready: false, reason: 'baseline-inspection-failed', detailsSuppressed: true }) + '\n');
    process.exitCode = 1;
  }
}
