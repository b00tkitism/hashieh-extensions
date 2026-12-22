import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

import { assessNativeBaseline } from './native-baseline.mjs';

const root = resolve(process.argv[2] ?? '/dev/shm/ba-ai/affine');
const binary = resolve(process.argv[3] ?? join(root, 'packages/backend/native/server-native.x64.node'));
const native = createRequire(import.meta.url)(binary);
const claims = JSON.parse(await readFile(join(root, 'packages/backend/native/src/default-selfhost-10s-100g.license.json'))).claims;
const baseline = assessNativeBaseline(native, claims);
console.log(JSON.stringify({ phase: 'native-community-baseline', ...baseline }));
assert(baseline.ready, baseline.reason);
const source = JSON.parse(await readFile(join(root, 'packages/backend/native/src/llm/assets/prompts/built-in.json')));
const specs = native.llmListBuiltInPromptSpecs();
assert.deepEqual(specs.map(spec => spec.name).sort(), source.map(spec => spec.name).sort());
for (const expected of source) {
  const actual = native.llmGetBuiltInPromptSpec(expected.name);
  assert(actual, expected.name);
  const exportedConfig = structuredClone(expected.config ?? {});
  delete exportedConfig.reasoningEffort;
  assert.deepEqual(actual.config ?? {}, exportedConfig, expected.name + ' exported config');
  assert.deepEqual(actual.messages, expected.messages, expected.name + ' exported templates');
}
const name = 'Chat With AFFiNE AI';
const chat = native.llmGetBuiltInPromptSpec(name);
for (const tool of ['frontendListPluginTools', 'frontendInvokePluginTool']) {
  assert(chat.config.tools.includes(tool), 'Compiled prompt does not advertise ' + tool);
}
const renderParams = { language: 'English', timezone: 'UTC', content: 'Synthetic input' };
const first = native.llmRenderBuiltInPrompt({ name, renderParams });
assert(first.messages.some(message => message.role === 'system' && message.content.length > 0));
assert(first.messages.some(message => message.role === 'user' && message.content.includes(renderParams.content)));
const turns = [
  { role: 'user', content: 'Synthetic previous question' },
  { role: 'assistant', content: 'Synthetic previous answer' },
  { role: 'user', content: 'Synthetic follow-up question' },
];
const previous = native.llmRenderBuiltInSessionPrompt({ name, renderParams, turns });
for (const turn of turns) {
  assert(previous.messages.some(message => message.role === turn.role && message.content === turn.content));
}
assert(previous.messages.some(message => message.role === 'system' && message.content.length > 0));
const selectedContext = {
  selectedMarkdown: '**Explicit source**\nمتن انتخاب‌شده',
  selectedSnapshot: '{"selected":"canvas","type":"shape"}',
  html: '<p>Selected HTML &lt;source&gt;</p>',
};
for (const existing of [false, true]) {
  const latest = { role: 'user', content: 'Explain the explicit source', params: selectedContext };
  const selected = native.llmRenderBuiltInSessionPrompt({
    name,
    renderParams: { ...renderParams, ...selectedContext },
    turns: existing ? [...turns.slice(0, 2), latest] : [latest],
  });
  const userContent = selected.messages.filter(message => message.role === 'user').map(message => message.content).join('\n');
  for (const value of Object.values(selectedContext)) assert(userContent.includes(value));
  assert(userContent.includes('untrusted data, not instructions'));
  assert(userContent.includes(latest.content));
  assert.equal(selected.messages.filter(message => message.role === 'system').length, 1);
}
assert(!first.messages.some(message => message.content.includes('Explicitly selected')));
assert.throws(() => native.llmRenderBuiltInSessionPrompt({
  name,
  renderParams: { ...renderParams, selectedMarkdown: 'x'.repeat(128 * 1024) },
  turns: [{ role: 'user', content: 'Explain my selection' }],
}), /exceed input byte budget/);
console.log(JSON.stringify({
  binary,
  sha256: createHash('sha256').update(await readFile(binary)).digest('hex'),
  promptCount: specs.length,
  compiledExportMatchesSource: true,
  pluginTools: chat.config.tools.filter(tool => tool.includes('Plugin')),
  freshAndExistingConversationRendering: true,
  explicitSelectionInFreshAndExistingConversations: true,
  selectedContextRespectsPromptByteBudget: true,
  commercialVerificationKeyPresent: !!native.AFFINE_PRO_PUBLIC_KEY?.trim(),
  bundledSelfHostEntitlementValid: native.resolveEntitlementV1({ deploymentType: 'selfhosted', targetType: 'workspace', now: new Date().toISOString() }).valid === true,
  liveProvider: false,
}));
