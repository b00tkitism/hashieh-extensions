import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { readGraphQLRequest } from './chat-routing-workflow.mjs';

export async function checkContextOwnership(page, chat, output, engine, newDraft, terminal) {
  const content = chat.locator('ai-chat-content');
  const input = chat.getByTestId('chat-panel-input');
  await content.evaluate(async element => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const drawing = canvas.getContext('2d');
    drawing.fillStyle = '#ff0000';
    drawing.fillRect(0, 0, 1, 1);
    const bytes = Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]), character => character.charCodeAt(0));
    element.updateContext({
      quote: 'Owned quote',
      markdown: 'Owned markdown',
      images: [new File([bytes], 'owned.png', { type: 'image/png' })],
    });
    await element.updateComplete;
    await element.querySelector('ai-chat-composer').updateComplete;
    await element.querySelector('ai-chat-input').updateComplete;
  });
  await input.fill('Owned selection question');
  const release = Promise.withResolvers();
  const holdMessage = async route => {
    const payload = await readGraphQLRequest(route.request());
    if (payload?.operationName === 'createCopilotMessage') await release.promise;
    await route.fallback();
  };
  await page.route('**/graphql', holdMessage);
  try {
    const [request] = await Promise.all([
      page.waitForRequest(async request => (await readGraphQLRequest(request))?.operationName === 'createCopilotMessage'),
      chat.getByRole('button', { name: 'Send message', exact: true }).click(),
    ]);
    const options = (await readGraphQLRequest(request)).variables.options;
    assert.equal(options.content, 'Owned selection question');
    assert.equal(options.params.selectedMarkdown, 'Owned markdown');
    const stale = await content.evaluate(element => {
      const input = element.querySelector('ai-chat-input');
      const image = element.chatContextValue.images[0];
      const grid = input.querySelector('image-preview-grid');
      element.updateContext({ quote: 'Temporary quote', markdown: 'Temporary markdown' });
      element.updateContext({ quote: 'Owned quote', markdown: 'Owned markdown' });
      element.updateImages({ type: 'append', images: [image] });
      element.updateImages({ type: 'append', images: [image] });
      grid.onImageRemove(0);
      grid.onImageRemove(0);
      return {
        childStillStale: input.chatContextValue !== element.chatContextValue,
        childImages: input.chatContextValue.images.length,
        parentImages: element.chatContextValue.images.length,
      };
    });
    assert.deepEqual(stale, { childStillStale: true, childImages: 1, parentImages: 2 });
    await input.fill('Next input');
    release.resolve();
    await terminal();
    const retained = await content.evaluate(async element => {
      const saved = await element.aiDraftService.getDraft();
      return {
        status: element.runtime.getSnapshot().status,
        quote: element.chatContextValue.quote,
        markdown: element.chatContextValue.markdown,
        images: element.chatContextValue.images.map(image => image.name),
        saved: { input: saved.input, quote: saved.quote, markdown: saved.markdown, images: saved.images.map(image => image.name) },
      };
    });
    assert.deepEqual(retained, {
      status: 'success', quote: 'Owned quote', markdown: 'Owned markdown', images: ['owned.png', 'owned.png'],
      saved: { input: 'Next input', quote: 'Owned quote', markdown: 'Owned markdown', images: ['owned.png', 'owned.png'] },
    });
    assert.equal(await input.inputValue(), 'Next input');
    await chat.locator('ai-chat-input image-preview-grid img').nth(1).waitFor();
    const pixels = await chat.locator('ai-chat-input image-preview-grid img').evaluateAll(elements => Promise.all(elements.map(async image => {
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const drawing = canvas.getContext('2d');
      drawing.drawImage(image, 0, 0, 1, 1);
      return [...drawing.getImageData(0, 0, 1, 1).data];
    })));
    assert.deepEqual(pixels, [[255, 0, 0, 255], [255, 0, 0, 255]]);
    await page.screenshot({ path: join(output, `${engine}-context-ownership.png`), animations: 'disabled' });
  } finally {
    release.resolve();
    await page.unroute('**/graphql', holdMessage);
  }
  await input.fill('');
  await newDraft();
  const [request, result] = await Promise.all([
    page.waitForRequest(async request => (await readGraphQLRequest(request))?.operationName === 'createCopilotMessage'),
    content.evaluate(async element => {
      const input = element.querySelector('ai-chat-input');
      element.updateContext({ quote: 'Unrendered quote', markdown: 'Unrendered markdown', images: [] });
      const staleAtSend = input.chatContextValue !== element.chatContextValue;
      await input.send('Authoritative selection question');
      const saved = await element.aiDraftService.getDraft();
      return {
        staleAtSend,
        status: element.runtime.getSnapshot().status,
        quote: element.chatContextValue.quote,
        markdown: element.chatContextValue.markdown,
        images: element.chatContextValue.images.length,
        saved: { quote: saved.quote, markdown: saved.markdown, images: saved.images.length },
      };
    }),
  ]);
  await terminal();
  assert.equal((await readGraphQLRequest(request)).variables.options.params.selectedMarkdown, 'Unrendered markdown');
  assert.deepEqual(result, { staleAtSend: true, status: 'success', quote: '', markdown: '', images: 0, saved: { quote: '', markdown: '', images: 0 } });
  const evidence = {
    engine,
    parentContextOwnership: true,
    quoteAndMarkdownRestorationPreserved: true,
    duplicateImageOccurrencesPreserved: true,
    staleRenderedImageRemovalIsExact: true,
    actualIndexedDBPersistence: true,
    bothRetainedImagePreviewsDecoded: true,
    finalAnswerVisibleInDOM: true,
    authoritativeUnrenderedContextOnGraphQLWire: true,
    realBundledClient: true,
    contextSetup: 'actual parent methods',
    sessionMessageAndStreamResponses: 'synthetic',
    realProvider: false,
  };
  await writeFile(join(output, `${engine}-context-ownership.json`), JSON.stringify(evidence, null, 2) + '\n');
  console.log(JSON.stringify(evidence));
  await newDraft();
}
