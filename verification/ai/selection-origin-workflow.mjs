import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkSelectionOrigin(page, chat, output, engine) {
  await page.getByTestId('mobile-ai-chat-button').click();
  const input = chat.getByTestId('chat-panel-input');
  await input.waitFor();
  await page.evaluate(() => {
    const chunks = window.rspackChunk_affine_monorepo;
    if (!chunks?.push) throw new Error('Expected the actual bundled client');
    chunks.push([['betteraffine-selection-origin-fixture'], {}, runtime => {
      const eventModules = Object.entries(runtime.m).filter(([, factory]) => /requestInsertTemplate\s*:/.test(factory.toString()));
      const requestModules = Object.entries(runtime.m).filter(([, factory]) => factory.toString().includes('requestOpenWithChat.prepare'));
      if (eventModules.length !== 1 || requestModules.length !== 1) throw new Error(`Unexpected selection module count: ${eventModules.length}/${requestModules.length}`);
      const events = Object.values(runtime(eventModules[0][0])).find(value => value?.requestOpenWithChat && value?.requestSendWithChat);
      const request = Object.values(runtime(requestModules[0][0])).find(value => typeof value === 'function');
      if (!events || !request) throw new Error('Actual selection request implementation unavailable');
      const host = document.querySelector('editor-host');
      window.selectionOriginFixture = { events, request, host, selections: host.selection.value.map(selection => selection.toJSON()) };
    }]);
  });
  try {
    const result = await page.evaluate(async () => {
      const { host, request, events } = window.selectionOriginFixture;
      const model = host.store.getModelsByFlavour('affine:paragraph').find(model => model.props.text.toString().length >= 16);
      if (!model) throw new Error('A real paragraph selection is required');
      const text = model.props.text.toString();
      const select = index => host.selection.fromJSON([{ type: 'text', from: { blockId: model.id, index, length: 5 }, to: null, reverse: false }]);
      const delivered = [];
      const subscription = events.requestOpenWithChat.subscribe(value => { if (value) delivered.push({ input: value.input, quote: value.context?.quote }); });
      try {
        select(0);
        const first = request({ kind: 'open', params: { host, input: 'Captured original selection' } });
        select(6);
        await first;
        const original = delivered.splice(0);
        select(0);
        const older = request({ kind: 'open', params: { host, input: 'Obsolete selection request' } });
        select(6);
        const newer = request({ kind: 'open', params: { host, input: 'Newest selection request' } });
        await Promise.all([older, newer]);
        return { original, latest: delivered, expectedOriginal: text.slice(0, 5).trimEnd(), expectedLatest: text.slice(6, 11).trimEnd() };
      } finally { subscription.unsubscribe(); }
    });
    assert.deepEqual(result.original, [{ input: 'Captured original selection', quote: result.expectedOriginal }]);
    assert.deepEqual(result.latest, [{ input: 'Newest selection request', quote: result.expectedLatest }]);
    await page.waitForFunction(() => document.querySelector('[data-testid="chat-panel-input"]')?.value === 'Newest selection request');
    assert.equal(await chat.locator('ai-chat-content').evaluate(element => element.chatContextValue.quote), result.expectedLatest);
    await page.screenshot({ path: join(output, `${engine}-selection-origin.png`), animations: 'disabled' });
    const destination = await page.evaluate(async () => {
      const { host, request, events } = window.selectionOriginFixture;
      const input = document.querySelector('ai-chat-input');
      const runtime = input?.runtime;
      if (!runtime) throw new Error('Actual mounted chat runtime is required');
      await runtime.dispatch({ type: 'openSessionObject', session: { sessionId: 'selection-destination-fixture', docId: host.store.id, messages: [{ id: 'selection-fixture-message', role: 'user', content: 'Synthetic selection fixture history', createdAt: '2026-12-22T00:00:00.000Z' }], title: 'Selection fixture' } });
      await input.updateComplete;
      if (!runtime.getSnapshot().uiPolicy.canCreateNewSession) throw new Error('Selection fixture must establish a ready chat before switching tabs');
      const delivered = [];
      const subscription = events.requestOpenWithChat.subscribe(value => { if (value) delivered.push(value.input); });
      try {
        const previousTab = runtime.getSnapshot().activeTabId;
        const preparing = request({ kind: 'open', params: { host, input: 'Obsolete destination selection' } });
        await runtime.dispatch({ type: 'createNewSession' });
        const switchedTab = runtime.getSnapshot().activeTabId;
        await preparing;
        const afterSwitch = delivered.splice(0);
        await input.updateComplete;
        const typing = request({ kind: 'open', params: { host, input: 'Do not replace newer typing' } });
        input.textarea.value = 'Newer typed follow-up';
        input.textarea.dispatchEvent(new Event('input', { bubbles: true }));
        await typing;
        await input.updateComplete;
        await input.aiDraftService.getDraft();
        return { changedTab: previousTab !== switchedTab, afterSwitch, afterTyping: delivered, input: input.textarea.value, pending: input.deferredChatRequests.size };
      } finally { subscription.unsubscribe(); }
    });
    assert.equal(destination.changedTab, true);
    assert.deepEqual(destination.afterSwitch, []);
    assert.deepEqual(destination.afterTyping, []);
    assert.equal(destination.input, 'Newer typed follow-up');
    assert.equal(destination.pending, 0);
    await page.screenshot({ path: join(output, `${engine}-selection-destination.png`), animations: 'disabled' });
    await chat.getByRole('button', { name: 'Close', exact: true }).click();
    await chat.waitFor({ state: 'detached' });
    const closed = await page.evaluate(async () => {
      const { host, request } = window.selectionOriginFixture;
      const hadInput = !!document.querySelector('ai-chat-input');
      await request({ kind: 'open', params: { host, input: 'Open chat from editor selection' } });
      return { hadInput };
    });
    assert.equal(closed.hadInput, false);
    await input.waitFor();
    await page.waitForFunction(() => document.querySelector('[data-testid="chat-panel-input"]')?.value === 'Open chat from editor selection');
    assert.equal(await chat.locator('ai-chat-content').evaluate(element => element.chatContextValue.quote), result.expectedLatest);
    const evidence = { engine, actualBundledSelectionRequest: true, actualEditorAndExporters: true, synchronousSelectionCapture: true, newerRequestOwnsPublication: true, actualComposerReceivesLatestSelection: true, realRuntimeTabSwitchCancelsSelection: true, newerTypingCancelsSelection: true, preparationMonitorsReleased: true, closedChatRequestOpensNewDestination: true, selectionInput: 'native selection manager API', destinationSession: 'synthetic ready session dispatched through actual runtime', realProvider: false };
    await writeFile(join(output, `${engine}-selection-origin.json`), JSON.stringify(evidence, null, 2) + '\n');
    console.log(JSON.stringify(evidence));
  } finally {
    await input.fill('');
    await chat.locator('ai-chat-content').evaluate(async element => {
      element.updateContext({ quote: '', markdown: '', images: [] });
      await element.aiDraftService.getDraft();
    });
    await page.evaluate(() => {
      const fixture = window.selectionOriginFixture;
      fixture.events.requestOpenWithChat.next(null);
      fixture.events.requestSendWithChat.next(null);
      fixture.host.selection.fromJSON(fixture.selections);
      delete window.selectionOriginFixture;
    });
    await chat.getByRole('button', { name: 'Close', exact: true }).click();
    await chat.waitFor({ state: 'detached' });
  }
}
