import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export function parseCandidateStream(body) {
  assert(Buffer.byteLength(body) <= 1024 * 1024);
  return body.split(/\r?\n\r?\n/).flatMap(frame => {
    const lines = frame.split(/\r?\n/);
    const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() ?? 'message';
    const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n');
    return data ? [{ event, data: JSON.parse(data) }] : [];
  });
}

function findBacklinks(value, identity, depth = 0) {
  if (depth > 12 || !value || typeof value !== 'object') return undefined;
  if (value.targetBlockId === identity.blockId && value.targetDocId === identity.docId &&
    typeof value.complete === 'boolean' && Number.isInteger(value.scannedDocuments) && Array.isArray(value.results)) return value;
  for (const child of Object.values(value)) {
    const found = findBacklinks(child, identity, depth + 1);
    if (found) return found;
  }
  return undefined;
}

export async function checkCandidateChatRoundTrip({ page, output, report, authorizeGenerations, captureDirectory }) {
  await page.keyboard.press('Escape');
  await page.locator('editor-host').first().waitFor();
  const identity = await page.locator('editor-host').first().evaluate(host => {
    const paragraph = host.store.getModelsByFlavour('affine:paragraph').find(model => model.props.text.toString().trim());
    if (!paragraph) throw new Error('Expected actual initialized document content');
    return { docId: host.store.id, blockId: paragraph.id };
  });
  const chat = page.getByTestId('sidebar-tab-content-chat');
  if (!await page.getByTestId('sidebar-tab-chat').isVisible()) await page.getByTestId('right-sidebar-toggle').click();
  await page.getByTestId('sidebar-tab-chat').click();
  const input = chat.getByTestId('chat-panel-input');
  await input.waitFor();
  const prompt = `This is a read-only plugin integration test in my own workspace. Use frontend_list_plugin_tools, then invoke the returned Block index backlinks action through frontend_invoke_plugin_tool with its exact tool_id and revision. The focused document ID is ${identity.docId}; the target blockId is ${identity.blockId}. Pass limit 1. Call no other tools and do not change any document. Only after receiving the actual plugin result, reply AFFINE_PLUGIN_E2E_OK followed by one sentence describing the result, including whether it is complete.`;
  await input.fill(prompt);
  await page.waitForFunction(() => document.querySelector('[data-testid="chat-panel-send"]')?.getAttribute('aria-disabled') === 'false');
  await page.screenshot({ path: join(output, 'chromium-chat-ready.png'), animations: 'disabled' });
  report({ phase: 'browser-live-chat-ready', actualEditorContext: true, normalUserInput: true });
  await authorizeGenerations();
  const streamed = page.waitForResponse(response => /\/api\/copilot\/chat\/[^/]+\/stream-object(?:\?|$)/.test(response.url()), { timeout: 180000 })
    .then(async response => {
      assert.equal(response.status(), 200);
      const body = await response.text();
      assert(Buffer.byteLength(body) <= 1024 * 1024);
      await writeFile(join(captureDirectory, 'chat-stream.sse'), body, { mode: 0o600, flag: 'wx' });
      return parseCandidateStream(body);
    });
  await chat.getByTestId('chat-panel-send').click();
  let deadline;
  const events = await Promise.race([
    streamed,
    new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error('Real candidate stream exceeded test deadline')), 180000); }),
  ]).finally(() => clearTimeout(deadline));
  const messages = events.filter(event => event.event === 'message').map(event => event.data);
  const results = messages.filter(message => message.type === 'tool-result');
  const names = results.map(result => result.toolName);
  const invocation = results.find(result => result.toolName === 'frontend_invoke_plugin_tool');
  const backlinkResult = findBacklinks(invocation?.result, identity);
  const answer = messages.filter(message => message.type === 'text-delta').map(message => message.textDelta).join('');
  report({ phase: 'browser-live-chat-stream', complete: events.some(event => event.event === 'complete'),
    streamErrors: events.filter(event => event.event === 'error').map(event => ({ status: event.data?.status ?? null })),
    toolResults: names, pluginResultMatchedDocument: !!backlinkResult,
    assistantMarkerPresent: answer.includes('AFFINE_PLUGIN_E2E_OK'), mockedResponses: false });
  assert(events.some(event => event.event === 'complete'));
  assert(!events.some(event => event.event === 'error'));
  assert(names.includes('frontend_list_plugin_tools'));
  assert(backlinkResult, 'Expected an actual matching plugin tool result');
  assert(answer.includes('AFFINE_PLUGIN_E2E_OK'));
  await chat.locator('chat-message-assistant').filter({ hasText: 'AFFINE_PLUGIN_E2E_OK' }).waitFor();
  await page.screenshot({ path: join(output, 'chromium-ai-plugin-roundtrip.png'), animations: 'disabled' });
  report({ phase: 'browser-live-ai-plugin-roundtrip', passed: true, actualProvider: true,
    actualPlugin: 'ir.abnoos.block-index', backlinks: backlinkResult.results.length,
    complete: backlinkResult.complete, scannedDocuments: backlinkResult.scannedDocuments,
    renderedAssistantResponse: true, injectedToolResults: false });
}
