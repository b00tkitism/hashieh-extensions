import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { captureCandidateEventSource } from './candidate-event-source.mjs';

export async function checkCandidateFlashcards({ page, output, report, authorizeGenerations, captureDirectory, live, denyGeneration = false }) {
  assert(!(live && denyGeneration));
  await page.keyboard.press('Escape');
  const paragraph = page.locator('affine-paragraph').first();
  await paragraph.waitFor();
  const previous = await paragraph.getAttribute('data-block-id');
  await page.getByTestId('sidebar-new-page-button').click();
  await page.waitForFunction(old => {
    const current = document.querySelector('affine-paragraph')?.getAttribute('data-block-id');
    return current && current !== old;
  }, previous);
  await page.locator('doc-title .inline-editor').first().click();
  await page.keyboard.type('AI flashcard QA');
  await paragraph.click();
  await page.keyboard.type('Water freezes at zero degrees Celsius at standard atmospheric pressure.');
  await page.keyboard.type(' /draft card', { delay: 30 });
  await page.getByText('Draft flashcard with AI', { exact: true }).last().click();
  const panel = page.getByRole('dialog', { name: 'Draft flashcard with AI', exact: true });
  await panel.waitFor();
  const blockId = await paragraph.getAttribute('data-block-id');
  const readState = () => page.locator('editor-host').first().evaluate((host, blockId) => {
    const store = host.store;
    const records = store.spaceDoc.share.get(`ext:ir.abnoos.flashcards:${blockId}`)?.toJSON() ?? {};
    const schedules = store.workspace.doc.share.get('plugin:ir.abnoos.flashcards')?.toJSON() ?? {};
    return { docId: store.id, text: store.getBlock(blockId).model.props.text.toString(), records, schedules };
  }, blockId);
  const before = await readState();
  assert.equal(before.records.question, undefined);
  assert.equal(Object.keys(before.schedules).filter(key => key.startsWith('schedule:')).length, 0);
  assert.equal((await panel.locator('.hsh-source').innerText()).trim(), before.text.trim());
  const generate = panel.getByRole('button', { name: 'Generate draft', exact: true });
  const save = panel.getByRole('button', { name: 'Save card', exact: true });
  assert(await generate.isEnabled());
  assert(await save.isDisabled());
  await page.screenshot({ path: join(output, 'chromium-flashcard-ready.png'), animations: 'disabled' });
  report({ phase: 'browser-flashcard-ready', actualPlugin: true, actualSource: true, modelInvoked: false });
  if (!live && !denyGeneration) {
    await panel.getByRole('button', { name: 'Discard', exact: true }).click();
    await panel.waitFor({ state: 'hidden' });
    assert.deepEqual(await readState(), before);
    report({ phase: 'browser-flashcard-preflight', passed: true, sourceAndSchedulesUnchanged: true, modelInvoked: false });
    return;
  }
  if (live) await authorizeGenerations();
  page.on('response', response => {
    const pathname = new URL(response.url()).pathname;
    const routeQuery = pathname === '/graphql' && response.request().postData()?.includes('getCopilotRouteOptions');
    if (!routeQuery && !['/api/copilot/plugins/capabilities', '/api/copilot/plugins/availability'].includes(pathname)) return;
    response.json().then(body => report({ phase: 'browser-plugin-route-observation',
      endpoint: routeQuery ? 'route-options' : pathname, status: response.status(),
      generation: body.generation ?? null, routeCheck: body.routeCheck ?? null,
      available: typeof body.available === 'boolean' ? body.available : null,
      choices: body.data?.currentUser?.copilot?.routeOptions?.choices?.length ?? null,
      errors: Array.isArray(body.errors) ? body.errors.length : 0,
    })).catch(() => {});
  });
  const capture = await captureCandidateEventSource(page, url => /\/api\/copilot\/chat\/[^/]+\/plugin-stream(?:\?|$)/.test(url));
  const streamed = capture.result;
  const clicked = generate.click();
  let deadline;
  const events = await Promise.race([
    Promise.all([clicked, streamed]).then(results => results[1]),
    panel.getByRole('status').filter({ hasText: 'AI is not configured or available here.' }).waitFor({ timeout: 120000 })
      .then(() => { throw new Error('Plugin availability rejected before generation'); }),
    new Promise((resolve, reject) => { deadline = setTimeout(() => reject(new Error('Plugin generation exceeded test deadline')), 120000); }),
  ]).finally(async () => {
    clearTimeout(deadline);
    await capture.dispose();
  });
  await writeFile(join(captureDirectory, denyGeneration ? 'flashcard-denied-events.json' : 'flashcard-events.json'), JSON.stringify(events), { mode: 0o600, flag: 'wx' });
  if (denyGeneration) {
    assert(events.some(event => event.event === 'error'));
    assert(!events.some(event => event.event === 'complete'));
    await panel.getByRole('status').filter({ hasText: 'AI could not finish this draft.' }).waitFor();
    assert(await save.isDisabled());
    assert.deepEqual(await readState(), before);
    await page.screenshot({ path: join(output, 'chromium-flashcard-budget-denied.png'), animations: 'disabled' });
    await panel.getByRole('button', { name: 'Discard', exact: true }).click();
    await panel.waitFor({ state: 'hidden' });
    assert.deepEqual(await readState(), before);
    report({ phase: 'browser-plugin-budget-denial', passed: true, realPluginStreamRequested: true,
      rejectedStreamNeverCompleted: true, noCardOrScheduleCreated: true, sourceUnchanged: true });
    return;
  }
  assert(events.some(event => event.event === 'complete'));
  assert(!events.some(event => event.event === 'error'));
  assert(!events.some(event => ['tool-call', 'tool-result'].includes(event.data?.type)));
  assert(events.some(event => event.data?.type === 'text-delta' && event.data.textDelta));
  await panel.getByRole('status').filter({ hasText: 'Draft ready.' }).waitFor();
  const question = panel.getByLabel('Question', { exact: true });
  const answer = panel.getByLabel('Answer', { exact: true });
  assert((await question.inputValue()).trim());
  assert((await answer.inputValue()).trim());
  assert.deepEqual(await readState(), before);
  const reviewedQuestion = `Reviewed: ${await question.inputValue()}`;
  const reviewedAnswer = await answer.inputValue();
  await question.fill(reviewedQuestion);
  await page.screenshot({ path: join(output, 'chromium-flashcard-draft.png'), animations: 'disabled' });
  await save.click();
  await panel.waitFor({ state: 'hidden' });
  const after = await readState();
  assert.equal(after.text, before.text);
  assert.equal(after.records.question, reviewedQuestion);
  assert.equal(after.records.answer, reviewedAnswer);
  assert.equal(after.records.answerSource, before.text);
  const schedules = Object.entries(after.schedules).filter(([key]) => key.startsWith('schedule:'));
  assert.equal(schedules.length, 1);
  assert.equal(schedules[0][1].doc, before.docId);
  assert.equal(schedules[0][1].block, blockId);
  await page.screenshot({ path: join(output, 'chromium-flashcard-saved.png'), animations: 'disabled' });
  report({ phase: 'browser-live-plugin-generation', passed: true, actualProvider: true,
    actualPlugin: 'ir.abnoos.flashcards', streamed: true, recursiveTools: false,
    unchangedBeforeApproval: true, editedAndExplicitlySaved: true, sourceUnchanged: true, schedulesCreated: 1 });
}
