import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function readGraphQLRequest(request) {
  if (new URL(request.url()).pathname !== '/graphql' || request.method() !== 'POST') return undefined;
  const contentType = request.headers()['content-type'];
  let payload;
  if (contentType?.startsWith('multipart/form-data')) {
    const response = new Response(request.postDataBuffer(), { headers: { 'content-type': contentType } });
    const form = await response.formData();
    const operations = form.get('operations');
    assert.equal(typeof operations, 'string');
    payload = JSON.parse(operations);
  } else {
    payload = request.postDataJSON();
  }
  return payload ? { ...payload, operationName: payload.operationName ?? payload.name } : undefined;
}

export async function checkChatRouting(page, chat, output, engine) {
  const prompt = 'Queued request in the actual mobile client';
  const context = {
    quote: 'Explicit source quote',
    markdown: '**Explicit source quote**',
    html: '<p>Explicit selected source</p>',
    combinedElementsMarkdown: 'Explicit selected source',
    snapshot: '{"selected":"canvas","type":"shape"}',
  };
  await page.evaluate(() => {
    const chunks = window.rspackChunk_affine_monorepo;
    if (!chunks?.push) throw new Error('Expected the actual bundled client');
    chunks.push([['betteraffine-chat-routing-fixture'], {}, runtime => {
      const candidates = Object.entries(runtime.m).filter(([, factory]) =>
        /requestInsertTemplate\s*:/.test(factory.toString())
      );
      if (candidates.length !== 1) throw new Error(`Expected one AI event module; found ${candidates.length}`);
      const events = Object.values(runtime(candidates[0][0])).find(value =>
        value?.requestOpenWithChat && value?.requestSendWithChat && value?.userInfo
      );
      if (!events) throw new Error('Actual AI event channels are unavailable');
      window.chatRoutingFixture = events;
    }]);
  });
  try {
    assert.equal(await chat.count(), 0);
    await page.evaluate(() => {
      const editor = document.querySelector('editor-host');
      const unrelated = document.createElement('div');
      unrelated.id = 'unrelated-chat-routing-host';
      unrelated.store = {
        id: 'unrelated-document',
        workspace: editor.store.workspace,
      };
      document.body.append(unrelated);
      window.chatRoutingFixture.requestOpenWithChat.next({
        host: unrelated,
        input: 'This request must not open another editor',
        context: {},
      });
    });
    await page.waitForTimeout(100);
    assert.equal(await chat.count(), 0);
    await page.evaluate(({ prompt, context }) => {
      window.chatRoutingFixture.requestOpenWithChat.next(null);
      document.getElementById('unrelated-chat-routing-host').remove();
      window.chatRoutingFixture.requestOpenWithChat.next({
        host: document.querySelector('editor-host'),
        input: prompt,
        context,
      });
    }, { prompt, context });
    const input = chat.getByTestId('chat-panel-input');
    await input.waitFor();
    await page.waitForFunction(prompt =>
      document.querySelector('[data-testid="chat-panel-input"]')?.value === prompt,
    prompt);
    await page.waitForFunction(() => {
      const content = document.querySelector('ai-chat-content');
      return content?.runtime?.getSnapshot().readiness === 'ready';
    });
    const selected = await chat.locator('ai-chat-composer').evaluate(element => ({
      quote: element.chatContextValue.quote,
      markdown: element.chatContextValue.markdown,
      chips: element.chips.filter(chip => chip.html).map(chip => ({
        html: chip.html,
        markdown: chip.combinedElementsMarkdown,
        snapshot: chip.snapshot,
      })),
    }));
    assert.deepEqual(selected, {
      quote: context.quote,
      markdown: context.markdown,
      chips: [{ html: context.html, markdown: context.combinedElementsMarkdown, snapshot: context.snapshot }],
    });
    assert.equal(await page.evaluate(() => window.chatRoutingFixture.requestOpenWithChat.value), null);
    await page.screenshot({ path: join(output, engine + '-queued-context.png'), animations: 'disabled' });
    if (process.env.BA_AI_SEND_FIXTURE === '1') {
      const [request] = await Promise.all([
        page.waitForRequest(async request =>
          (await readGraphQLRequest(request))?.operationName === 'createCopilotMessage'
        ),
        chat.getByRole('button', { name: 'Send message', exact: true }).click(),
      ]);
      const options = (await readGraphQLRequest(request)).variables.options;
      assert.equal(options.content, prompt);
      assert.equal(options.params.selectedMarkdown, context.markdown + '\n\n' + context.combinedElementsMarkdown);
      assert.equal(options.params.selectedSnapshot, context.snapshot);
      assert.equal(options.params.html, context.html);
      await writeFile(join(output, engine + '-selected-message.json'), JSON.stringify(options, null, 2) + '\n');
      await page.waitForFunction(() => ['error', 'success'].includes(document.querySelector('ai-chat-content')?.runtime?.getSnapshot().status));
      assert.equal(await chat.locator('ai-chat-content').evaluate(element => element.runtime.getSnapshot().status), 'error', 'Rejected or malformed message persistence must not report a successful answer');
      console.log(JSON.stringify({ engine, selectedContextOnGraphQLWire: true, sessionCreation: 'synthetic response', messageCreation: process.env.BA_AI_MESSAGE_ACK_FIXTURE === '1' ? 'synthetic malformed acknowledgement' : 'intentionally unavailable', realProvider: false }));
      if (process.env.BA_AI_UNPERSISTED_DRAFT_FIXTURE === '1') {
        await chat.getByRole('button', { name: 'Close', exact: true }).click();
        await chat.waitFor({ state: 'detached' });
        await page.getByTestId('mobile-ai-chat-button').click();
        await input.waitFor();
        const draft = await chat.locator('ai-chat-input').evaluate(element => element.aiDraftService.getDraft());
        assert.equal(draft.input, prompt, 'A request rejected before message persistence must remain recoverable after closing chat');
        assert.equal(draft.quote, context.quote);
        assert.equal(draft.markdown, context.markdown);
        console.log(JSON.stringify({ engine, unpersistedDraftRecoveredAfterClose: true, storedQuoteAndMarkdownPreserved: true, realProvider: false }));
      }
      if (process.env.BA_AI_RETRY_FIXTURE === '1') {
        const nextDraft = 'A different draft must not replace the retry';
        await input.fill(nextDraft);
        const retry = chat.locator('chat-message-assistant').getByTestId('ai-error-action-button');
        const bounds = await retry.boundingBox();
        assert(bounds && bounds.width >= 44 && bounds.height >= 44, 'Retry must have a 44px touch target: ' + JSON.stringify(bounds));
        await page.screenshot({ path: join(output, engine + '-retry-error.png'), animations: 'disabled' });
        await retry.focus();
        const [retriedRequest] = await Promise.all([
          page.waitForRequest(async request =>
            (await readGraphQLRequest(request))?.operationName === 'createCopilotMessage'
          ),
          page.keyboard.press('Enter'),
        ]);
        const retriedOptions = (await readGraphQLRequest(retriedRequest)).variables.options;
        assert.deepEqual(retriedOptions, options);
        await page.waitForFunction(() => document.querySelector('ai-chat-content')?.runtime?.getSnapshot().status === 'error');
        assert.equal(await input.inputValue(), nextDraft);
        assert.equal(await chat.locator('chat-message-user').count(), 1);
        await writeFile(join(output, engine + '-retried-message.json'), JSON.stringify(retriedOptions, null, 2) + '\n');
        console.log(JSON.stringify({ engine, realRetryKeyboardAction: true, retryTouchTarget: { width: bounds.width, height: bounds.height }, originalPayloadRetained: true, newerDraftPreserved: true, duplicateLocalUserMessage: false, realProvider: false }));
      }
    }
    await input.fill('New text before an explicit empty prefill');
    await page.evaluate(() => window.chatRoutingFixture.requestOpenWithChat.next({
      host: document.querySelector('editor-host'),
      input: '',
      context: { quote: '', markdown: '', html: null, combinedElementsMarkdown: null, snapshot: null },
    }));
    await page.waitForFunction(() =>
      document.querySelector('[data-testid="chat-panel-input"]')?.value === ''
    );
    assert.equal(await page.evaluate(() => window.chatRoutingFixture.requestOpenWithChat.value), null);
    await chat.getByRole('button', { name: 'Close', exact: true }).click();
    await chat.waitFor({ state: 'detached' });
    console.log(JSON.stringify({ engine, fullClientChatRouting: true, wrongEditorIgnored: true, queuedPromptConsumedOnce: true, initialSelectedContextPreserved: true, explicitEmptyPrefill: true, realProvider: false }));
  } finally {
    await page.evaluate(() => {
      window.chatRoutingFixture?.requestOpenWithChat.next(null);
      window.chatRoutingFixture?.requestSendWithChat.next(null);
      delete window.chatRoutingFixture;
      document.getElementById('unrelated-chat-routing-host')?.remove();
    });
  }
}
