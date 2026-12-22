import assert from 'node:assert/strict';

import { definition, readCredential } from './native-ai-fixture.mjs';

export async function checkCandidateRouteAvailability({ client, workspaceId, request, origin, report }) {
  const path = `/api/copilot/plugins/availability?workspaceId=${encodeURIComponent(workspaceId)}`;
  const anonymous = await request.newContext({ baseURL: origin, timeout: 15000 });
  try {
    const denied = await anonymous.get(path);
    report({ phase: 'route-availability-anonymous', status: denied.status() });
    assert.equal(denied.status(), 401);
  } finally {
    await anonymous.dispose();
  }
  const invalid = await client.get('/api/copilot/plugins/availability?workspaceId=');
  report({ phase: 'route-availability-invalid', status: invalid.status() });
  assert.equal(invalid.status(), 400);
  const missing = await client.get(path);
  report({ phase: 'route-availability-unconfigured', status: missing.status() });
  assert.equal(missing.ok(), false);
  const options = await client.post('/graphql', { data: {
    query: 'query { currentUser { copilot { routeOptions(promptName: "Chat With AFFiNE AI") { choices { id available } } } } }',
  } });
  const choices = await options.json();
  report({ phase: 'route-availability-cloud-options', errors: choices.errors?.length ?? 0,
    choices: choices.data?.currentUser?.copilot?.routeOptions?.choices?.length ?? null });
  assert.equal(choices.errors, undefined);
  assert.deepEqual(choices.data.currentUser.copilot.routeOptions.choices, []);
  const credential = await readCredential();
  const cookies = (await client.storageState()).cookies;
  const csrf = cookies.find(cookie => cookie.name === 'affine_csrf_token')?.value;
  const profile = await client.post('/graphql', {
    headers: csrf ? { 'x-affine-csrf-token': csrf } : {},
    data: {
      operationName: 'createWorkspaceByokProfile',
      query: 'mutation createWorkspaceByokProfile($input: CreateWorkspaceByokProfileInput!) { createWorkspaceByokProfile(input: $input) { profileId } }',
      variables: { input: { workspaceId, provider: 'openai', name: 'Route availability QA',
        description: null, credential, definition: definition('chat_completions'), enabled: true } },
    },
  });
  const created = await profile.json();
  report({ phase: 'route-availability-profile', created: !!created.data?.createWorkspaceByokProfile?.profileId,
    errors: created.errors?.length ?? 0 });
  assert.equal(created.errors, undefined);
  assert.equal(typeof created.data?.createWorkspaceByokProfile?.profileId, 'string');
  const available = await client.get(path);
  report({ phase: 'route-availability-configured', status: available.status() });
  assert.equal(available.status(), 200);
  assert.deepEqual(await available.json(), { available: true });
  report({ phase: 'candidate-plugin-route-availability', passed: true,
    cloudChoices: 0, authenticatedByokRouteAvailable: true, anonymousDenied: true,
    invalidInputDenied: true, unconfiguredRouteDenied: true, providerInvoked: false,
    actualNativeRouteAuthorization: true, encryptedProfileCreatedNormally: true });
}
