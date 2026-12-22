import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { readGraphQLRequest } from './chat-routing-workflow.mjs';

export async function checkRecoveredSourceSend(page, chat, output, engine, newDraft, terminal) {
  await newDraft();
  const content = chat.locator('ai-chat-content');
  const input = chat.getByTestId('chat-panel-input');
  const docId = await content.evaluate(element => {
    const request = element.runtime.options.request;
    const descriptor = Object.getOwnPropertyDescriptor(request, 'waitForSelectedSources');
    const calls = [];
    Object.defineProperty(request, 'waitForSelectedSources', {
      configurable: true,
      value: async (docIds, signal) => {
        signal?.throwIfAborted();
        calls.push([...docIds]);
      },
    });
    element.__recoveredSourceCalls = calls;
    element.__restoreRecoverySourceFixture = () => {
      if (descriptor) Object.defineProperty(request, 'waitForSelectedSources', descriptor);
      else delete request.waitForSelectedSources;
      delete element.__recoveredSourceCalls;
      delete element.__restoreRecoverySourceFixture;
    };
    return element.docId;
  });
  const context = {
    snapshot: '{"blocks":["recovered-source-fixture"]}',
    combinedElementsMarkdown: 'Recovered combined markdown',
    html: '<p>Recovered inert HTML</p>',
    docs: [docId],
    attachments: [{ sourceId: 'synthetic-recovered-blob', name: 'recovered.pdf' }],
  };
  const recovery = {
    format: 'affine-ai-draft-recovery', version: 2, owner: null,
    draft: { input: 'Recovered source request', quote: '', markdown: '', images: [], ...context },
    attachments: [],
  };
  try {
    const choosing = page.waitForEvent('filechooser');
    await chat.getByRole('button', { name: 'Import recovered draft', exact: true }).click();
    await (await choosing).setFiles([{ name: 'restored-sources.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(recovery)) }]);
    const review = page.getByTestId('ai-draft-recovery-review');
    await review.getByRole('button', { name: 'Import reviewed draft', exact: true }).click();
    await review.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.querySelector('ai-chat-composer')?.chips.filter(chip => chip.origin === 'selection').length === 3);
    assert.equal(await input.inputValue(), recovery.draft.input);
    assert.deepEqual(await content.evaluate(element => ({
      messages: element.runtime.getSnapshot().messages.length,
      sourceCalls: element.__recoveredSourceCalls,
      manualSources: element.runtime.getSnapshot().composer.scopeSelection.items,
    })), { messages: 0, sourceCalls: [], manualSources: [] });
    await page.screenshot({ path: join(output, `${engine}-restored-source-chips.png`), animations: 'disabled' });
    const [request] = await Promise.all([
      page.waitForRequest(async request => (await readGraphQLRequest(request))?.operationName === 'createCopilotMessage'),
      chat.getByRole('button', { name: 'Send message', exact: true }).click(),
    ]);
    const options = (await readGraphQLRequest(request)).variables.options;
    assert.equal(options.content, recovery.draft.input);
    assert.equal(options.params.selectedSnapshot, context.snapshot);
    assert.equal(options.params.selectedMarkdown, context.combinedElementsMarkdown);
    assert.equal(options.params.html, context.html);
    assert.deepEqual(options.params.scopeSelectors, [{ kind: 'document', id: docId }]);
    assert.deepEqual(options.attachments, ['synthetic-recovered-blob']);
    await terminal();
    const observed = await content.evaluate(async element => {
      const saved = await element.aiDraftService.getDraft();
      const fields = ['snapshot', 'combinedElementsMarkdown', 'html', 'docs', 'attachments'];
      return {
        status: element.runtime.getSnapshot().status,
        sourceCalls: element.__recoveredSourceCalls,
        context: Object.fromEntries(fields.map(field => [field, element.chatContextValue[field]])),
        saved: Object.fromEntries(fields.map(field => [field, saved[field]])),
      };
    });
    const empty = { snapshot: null, combinedElementsMarkdown: null, html: null, docs: [], attachments: [] };
    assert.deepEqual(observed, { status: 'success', sourceCalls: [[docId]], context: empty, saved: empty });
    await page.waitForFunction(() => document.querySelector('ai-chat-composer')?.chips.every(chip => chip.origin !== 'selection'));
    console.log(JSON.stringify({ engine, restoredSourceChips: true, explicitReviewedImport: true, noAutomaticGenerationOrSourceSync: true, actualGraphQLSourceMetadata: true, acknowledgedContextClearedInIndexedDB: true, selectedSourceReadiness: 'synthetic callback', sessionMessageAndStreamResponses: 'synthetic', realProvider: false }));
    await newDraft();
  } finally {
    await content.evaluate(element => element.__restoreRecoverySourceFixture?.());
  }
}

export async function checkDraftRecovery(page, scope, output, label, checkImage = false) {
  const input = scope.getByTestId('chat-panel-input');
  const exporter = scope.getByRole('button', { name: 'Export this draft', exact: true });
  const importer = scope.getByRole('button', { name: 'Import recovered draft', exact: true });
  const initialText = await input.inputValue();
  const downloadDraft = async name => {
    await exporter.click();
    const downloading = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    const download = await downloading;
    const path = join(output, `${label}-${name}.json`);
    await download.saveAs(path);
    return JSON.parse(await readFile(path, 'utf8'));
  };
  const choose = async value => {
    const choosing = page.waitForEvent('filechooser');
    await importer.click();
    const chooser = await choosing;
    await chooser.setFiles(value === null ? [] : [{ name: 'recovery.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) }]);
  };
  const waitInput = async value => {
    await page.waitForFunction(({ element, value }) => element.value === value, { element: await input.elementHandle(), value });
  };
  const initial = await downloadDraft('original');
  assert.equal(initial.draft.input, initialText);
  await choose(null);
  assert.equal(await input.inputValue(), initialText);
  const image = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ff0000';
    context.fillRect(0, 0, 1, 1);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  const file = { name: 'recovered.png', type: 'image/png', size: image.length, cacheKey: 'portable:0' };
  const missing = { name: 'unavailable.png', type: 'image/png', size: 12, cacheKey: 'portable:1' };
  const selectedContext = {
    snapshot: '{"blocks":["synthetic-recovery-selection"]}',
    combinedElementsMarkdown: '**recovered elements**',
    html: '<img src="https://inert-recovery.invalid/image" onerror="alert(1)">',
    docs: ['synthetic-recovery-document'],
    attachments: [{ sourceId: 'synthetic-recovery-source', name: 'selected.pdf' }],
  };
  const recovery = {
    format: 'affine-ai-draft-recovery', version: 2, owner: null,
    draft: { input: '  recovered پرسش\r\nnext line  \r\n', quote: '<img src=x onerror=alert(1)>', markdown: '**recovered**', images: [file, missing], ...selectedContext },
    attachments: [{ ...file, data: image.toString('base64'), missing: false }, { ...missing, data: null, missing: true }],
  };
  await choose(recovery);
  const review = page.getByTestId('ai-draft-recovery-review');
  await review.waitFor();
  assert.equal(await review.getByLabel('Recovered draft: Message', { exact: true }).inputValue(), recovery.draft.input.replace(/\r\n/g, '\n'));
  for (const [field, title] of [
    ['snapshot', 'Selection snapshot'],
    ['combinedElementsMarkdown', 'Selected elements Markdown'],
    ['html', 'Selected HTML (text only)'],
    ['docs', 'Document references'],
    ['attachments', 'Attachment references (not file contents)'],
  ]) {
    const value = selectedContext[field];
    assert.equal(await review.getByLabel(`Recovered draft: ${title}`, { exact: true }).inputValue(), typeof value === 'string' ? value : JSON.stringify(value, null, 2));
  }
  assert.equal(await review.locator('script,img,iframe').count(), 0);
  const bounds = await review.getByRole('button', { name: 'Import reviewed draft', exact: true }).boundingBox();
  assert(bounds && bounds.height >= 44 && bounds.width >= 44);
  await page.screenshot({ path: join(output, `${label}-import-review.png`) });
  await page.keyboard.press('Escape');
  await review.waitFor({ state: 'detached' });
  assert.equal(await input.inputValue(), initialText);
  await choose(recovery);
  await review.getByRole('button', { name: 'Import reviewed draft', exact: true }).click();
  await review.waitFor({ state: 'detached' });
  await waitInput(recovery.draft.input.replace(/\r\n/g, '\n'));
  await scope.getByRole('button', { name: 'Remove unavailable attachments', exact: true }).waitFor();
  if (checkImage) {
    await scope.locator('image-preview-grid img').first().waitFor();
    const preview = scope.locator('image-preview-grid img').first();
    await preview.evaluate(image => image.decode());
    assert.deepEqual(await preview.evaluate(image => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      return Array.from(context.getImageData(0, 0, 1, 1).data);
    }), [255, 0, 0, 255]);
    const remove = scope.getByRole('button', { name: 'Remove image: recovered.png', exact: true });
    const bounds = await remove.boundingBox();
    assert(bounds && bounds.height >= 44 && bounds.width >= 44);
    if (process.env.BA_AI_LAYOUT_PROBE === '1') {
      const viewport = page.viewportSize();
      assert(viewport);
      try {
        await page.setViewportSize({ ...viewport, height: 620 });
        const container = await scope.locator('.chat-panel-messages-container').boundingBox();
        const placeholder = await scope.locator('.messages-placeholder').boundingBox();
        assert(container && placeholder);
        await page.screenshot({ path: join(output, `${label}-crowded-history.png`) });
        assert(placeholder.y >= container.y - 1,
          `History placeholder begins above its container: ${JSON.stringify({ container, placeholder })}`);
      } finally {
        await page.setViewportSize(viewport);
      }
    }
  }
  const recovered = await downloadDraft('recovered');
  assert.equal(recovered.draft.input, recovery.draft.input);
  assert.equal(recovered.draft.quote, recovery.draft.quote);
  assert.equal(recovered.version, 2);
  for (const [field, value] of Object.entries(selectedContext)) assert.deepEqual(recovered.draft[field], value);
  const storedContext = await input.evaluate(async textarea => {
    const stored = await textarea.closest('ai-chat-input').aiDraftService.getDraft();
    return Object.fromEntries(['snapshot', 'combinedElementsMarkdown', 'html', 'docs', 'attachments'].map(field => [field, stored[field]]));
  });
  assert.deepEqual(storedContext, selectedContext);
  const sourceChips = await input.evaluate(textarea => textarea.closest('ai-chat-composer').chips.filter(chip => chip.origin === 'selection').map(chip => ({ docId: chip.docId, sourceId: chip.sourceId, snapshot: chip.snapshot })));
  assert(sourceChips.some(chip => chip.docId === selectedContext.docs[0]));
  assert(sourceChips.some(chip => chip.sourceId === selectedContext.attachments[0].sourceId));
  assert(sourceChips.some(chip => chip.snapshot === selectedContext.snapshot));
  assert.deepEqual(Buffer.from(recovered.attachments[0].data, 'base64'), image);
  assert.equal(recovered.attachments[1].missing, true);
  assert.equal(recovered.attachments[1].data, null);
  if (checkImage) {
    await scope.getByRole('button', { name: 'Remove image: recovered.png', exact: true }).focus();
    await page.keyboard.press('Enter');
    await scope.locator('image-preview-grid').waitFor({ state: 'detached' });
    await scope.getByRole('button', { name: 'Remove unavailable attachments', exact: true }).waitFor();
    const remaining = await downloadDraft('removed-image');
    assert.equal(remaining.attachments.length, 1);
    assert.equal(remaining.attachments[0].missing, true);
  }
  await choose({ format: 'invalid' });
  await importer.waitFor({ state: 'visible' });
  assert.equal(await input.inputValue(), recovery.draft.input.replace(/\r\n/g, '\n'));
  await choose(initial);
  await review.getByRole('button', { name: 'Import reviewed draft', exact: true }).click();
  await review.waitFor({ state: 'detached' });
  await waitInput(initialText);
  await scope.getByRole('button', { name: 'Remove unavailable attachments', exact: true }).waitFor({ state: 'detached' });
  console.log(JSON.stringify({ engine: label, reviewedRecoveryImport: true, filePickerCancellation: true, reviewEscapePreservesDraft: true, untrustedTextInert: true, exactTextAndImageExport: true, completeSelectionMetadataRoundTrip: true, indexedDbContextPreserved: true, missingMetadataPreserved: true, rejectedInvalidImport: true, originalDraftRestored: true, actualImagePreview: checkImage }));
}
