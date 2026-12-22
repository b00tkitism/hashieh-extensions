import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkContextOwnership } from './context-ownership-workflow.mjs';
import { checkRecoveredSourceSend } from './draft-recovery-workflow.mjs';

export function chatStreamResponse(mode) {
  const event = (type, data) =>
    `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  const content =
    event('message', { type: 'text-delta', textDelta: 'First ' }) +
    event('message', { type: 'text-delta', textDelta: 'last' });
  if (mode === 'complete') return content + event('complete', { version: 1 });
  if (mode === 'disconnect') return content;
  if (mode === 'malformed') return content + event('complete', { version: 2 });
  if (mode === 'server-error')
    return (
      content +
      event('error', {
        status: 500,
        name: 'INTERNAL_SERVER_ERROR',
        message: 'Synthetic stream failure',
      })
    );
  throw new Error('Unsupported chat stream fixture');
}

export async function checkChatStream(page, chat, output, engine, selectMode) {
  const observations = [];
  const streamRequest = request =>
    /^\/api\/copilot\/chat\/[^/]+\/stream-object$/.test(
      new URL(request.url()).pathname
    );
  const input = chat.getByTestId('chat-panel-input');
  const newDraft = async () => {
    const create = chat.getByTestId('ai-panel-new-chat');
    const draft = chat.getByTestId('ai-chat-draft-tab');
    await create.or(draft).filter({ visible: true }).first().waitFor();
    if (!(await draft.isVisible())) await create.click();
    await draft.waitFor();
    await page.waitForFunction(() => {
      const state = document
        .querySelector('ai-chat-content')
        ?.runtime?.getSnapshot();
      return state?.readiness === 'ready' && !state.activeSessionId;
    });
  };
  const terminal = async () => {
    await page.waitForFunction(() =>
      ['success', 'error'].includes(
        document.querySelector('ai-chat-content')?.runtime?.getSnapshot().status
      )
    );
    if ((await snapshot()).status === 'success') {
      try {
        await page.waitForFunction(() =>
          [...document.querySelectorAll('chat-message-assistant')].at(-1)?.innerText.includes('First last'),
        undefined, { timeout: 10000 });
      } catch (error) {
        console.log(JSON.stringify({ engine, finalRenderedAnswerMissing: true, runtime: await snapshot(), renderers: await page.locator('chat-message-assistant text-renderer').evaluateAll(elements => elements.map(element => ({ answer: element.answer, state: element.state, queuedAnswers: element._answers, visibleText: element.innerText, hasTimer: !!element._timer }))) }));
        throw error;
      }
    }
  };
  const snapshot = () =>
    chat.locator('ai-chat-content').evaluate(element => {
      const state = element.runtime.getSnapshot();
      const assistant = state.messages
        .filter(message => message.role === 'assistant')
        .at(-1);
      return {
        status: state.status,
        userMessages: state.messages.filter(message => message.role === 'user')
          .length,
        assistant:
          assistant?.streamObjects
            ?.filter(chunk => chunk.type === 'text-delta')
            .map(chunk => chunk.textDelta)
            .join('') ?? assistant?.content,
      };
    });
  await page.getByTestId('mobile-ai-chat-button').click();
  await input.waitFor();
  try {
    for (const mode of [
      'complete',
      'disconnect',
      'malformed',
      'server-error',
    ]) {
      selectMode(mode);
      await newDraft();
      await input.fill(`Synthetic ${mode} stream request`);
      await Promise.all([
        page.waitForRequest(streamRequest),
        chat.getByRole('button', { name: 'Send message', exact: true }).click(),
      ]);
      await terminal();
      const observed = await snapshot();
      assert.equal(observed.status, mode === 'complete' ? 'success' : 'error');
      assert.equal(observed.userMessages, 1);
      if (mode === 'complete') assert.equal(observed.assistant, 'First last');
      else
        await chat
          .locator('chat-message-assistant')
          .getByTestId('ai-error-action-button')
          .waitFor();
      await page.screenshot({
        path: join(output, `${engine}-stream-${mode}.png`),
        animations: 'disabled',
      });
      if (mode !== 'complete') {
        const draft = `Newer draft during ${mode} retry`;
        await input.fill(draft);
        selectMode('complete');
        const [request] = await Promise.all([
          page.waitForRequest(streamRequest),
          chat
            .locator('chat-message-assistant')
            .getByTestId('ai-error-action-button')
            .click(),
        ]);
        assert.equal(new URL(request.url()).searchParams.get('retry'), 'true');
        await terminal();
        assert.deepEqual(await snapshot(), {
          status: 'success',
          userMessages: 1,
          assistant: 'First last',
        });
        assert.equal(await input.inputValue(), draft);
      }
      observations.push({
        mode,
        ...observed,
        retryRecovered: mode !== 'complete',
        realProvider: false,
      });
      console.log(
        JSON.stringify({
          engine,
          streamScenario: mode,
          observedStatus: observed.status,
          retryRecovered: mode !== 'complete',
          realProvider: false,
        })
      );
    }
    await input.fill('');
    await newDraft();
    if (process.env.BA_AI_COMPOSER_OWNERSHIP_FIXTURE === '1') {
      selectMode('complete');
      const [request, owned] = await Promise.all([
        page.waitForRequest(streamRequest),
        chat.locator('ai-chat-content').evaluate(async element => {
          const runtime = element.runtime;
          const source = { kind: 'blob', blobId: 'synthetic-source-blob' };
          await runtime.dispatch({
            type: 'setComposerText',
            text: 'Original owned draft',
          });
          await runtime.dispatch({
            type: 'addAttachment',
            attachment: 'synthetic-shared-blob',
          });
          await runtime.dispatch({ type: 'addScopeSelector', item: source });
          const submit = runtime.prepareSend({ type: 'send' });
          await runtime.dispatch({
            type: 'setComposerText',
            text: 'Changed owned draft',
          });
          await runtime.dispatch({
            type: 'setComposerText',
            text: 'Original owned draft',
          });
          await runtime.dispatch({
            type: 'addAttachment',
            attachment: 'synthetic-shared-blob',
          });
          await runtime.dispatch({ type: 'removeScopeSelector', item: source });
          await runtime.dispatch({ type: 'addScopeSelector', item: source });
          await submit();
          const state = runtime.getSnapshot();
          const result = {
            status: state.status,
            text: state.composer.text,
            attachments: [...state.composer.attachments],
            sources: state.composer.scopeSelection.items.map(item => ({
              kind: item.kind,
              blobId: item.blobId,
            })),
          };
          await runtime.dispatch({ type: 'removeScopeSelector', item: source });
          await runtime.dispatch({ type: 'removeAttachment', index: 0 });
          await runtime.dispatch({ type: 'setComposerText', text: '' });
          return result;
        }),
      ]);
      assert(streamRequest(request));
      assert.deepEqual(owned, {
        status: 'success',
        text: 'Original owned draft',
        attachments: ['synthetic-shared-blob', 'synthetic-source-blob'],
        sources: [{ kind: 'blob', blobId: 'synthetic-source-blob' }],
      });
      console.log(
        JSON.stringify({
          engine,
          composerOccurrenceOwnership: true,
          sameTextRestorationPreserved: true,
          duplicateAttachmentPreserved: true,
          reselectedSourcePreserved: true,
          realBundledRuntime: true,
          runtimeActionInput: true,
          sessionMessageAndStreamResponses: 'synthetic',
          realProvider: false,
        })
      );
      await newDraft();
    }
    if (process.env.BA_AI_CONTEXT_OWNERSHIP_FIXTURE === '1') {
      selectMode('complete');
      await checkContextOwnership(page, chat, output, engine, newDraft, terminal);
    }
    if (process.env.BA_AI_RECOVERY_FIXTURE === '1') {
      selectMode('complete');
      await checkRecoveredSourceSend(page, chat, output, engine, newDraft, terminal);
    }
    await chat.getByRole('button', { name: 'Close', exact: true }).click();
    await chat.waitFor({ state: 'detached' });
    await writeFile(
      join(output, `${engine}-stream-results.json`),
      JSON.stringify(observations, null, 2) + '\n'
    );
    console.log(
      JSON.stringify({
        engine,
        nativeBrowserEventSource: true,
        explicitCompletionRetainsFinalText: true,
        successfulAnswerVisibleInDOM: true,
        disconnectedMalformedAndFailedStreamsRejected: true,
        persistedRequestRetryRecovers: true,
        newerDraftPreserved: true,
        sessionMessageAndStreamResponses: 'synthetic',
        realProvider: false,
      })
    );
  } finally {
    selectMode(undefined);
  }
}
