import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const binary = resolve(process.argv[2]);
const native = createRequire(import.meta.url)(binary);
const name = 'Chat With AFFiNE AI';
const selected = {
  selectedMarkdown: '**Earlier selected Markdown**',
  selectedSnapshot: '{"selected":"earlier canvas"}',
  html: '<p>Earlier selected HTML</p>',
};
const first = native.llmRenderBuiltInSessionPrompt({
  name,
  turns: [{ role: 'user', content: 'Explain this selection', params: selected }],
  renderParams: { ...selected, content: 'Explain this selection' },
});
for (const value of Object.values(selected)) {
  assert(first.messages.some(message => message.content.includes(value)), 'Latest selection is not rendered');
}
const turns = [
  { role: 'user', content: 'Explain this selection', params: selected },
  { role: 'assistant', content: 'Earlier answer' },
  { role: 'user', content: 'Explain the second part in more detail' },
];
const followup = native.llmRenderBuiltInSessionPrompt({
  name,
  turns,
  renderParams: { content: turns.at(-1).content },
});
for (const value of Object.values(selected)) {
  assert(followup.messages.some(message => message.role === 'user' && message.content.includes(value)), 'Historical selection was lost: ' + value);
}
assert(followup.messages.some(message => message.role === 'assistant' && message.content === 'Earlier answer'));
assert(followup.messages.some(message => message.role === 'user' && message.content === turns.at(-1).content));
assert.equal(followup.messages.filter(message => message.role === 'system').length, 1);
const largeHistory = structuredClone(turns);
largeHistory[0].params.selectedMarkdown = 'large historical selection '.repeat(8192);
const bounded = native.llmRenderBuiltInSessionPrompt({
  name,
  turns: largeHistory,
  renderParams: { content: turns.at(-1).content },
});
assert(!bounded.messages.some(message => message.content.includes('large historical selection')));
assert(bounded.messages.some(message => message.content === turns.at(-1).content));
const separate = native.llmRenderBuiltInSessionPrompt({
  name,
  turns,
  renderParams: { content: turns.at(-1).content, selectedMarkdown: 'New selection for this follow-up' },
});
const historical = separate.messages.find(message => message.content.includes(selected.selectedMarkdown));
assert(historical && !historical.content.includes('New selection for this follow-up'));
assert(separate.messages.some(message => message.content.includes('New selection for this follow-up')));
console.log(JSON.stringify({ binary, currentAndHistoricalSelectionPreserved: true, sourceRolesPreserved: true, renderedHistoricalContextBudgeted: true, historicalAndCurrentSelectionsSeparated: true, realProvider: false }));
