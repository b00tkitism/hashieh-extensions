import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function checkPendingInbox(page, peer, reloadPeer) {
  const identity = { id: 'browser-pending-request', createdAt: Date.now() };
  const before = await page.evaluate(() => window.draftFixture.read());
  await peer.evaluate(() => window.draftFixture.watchPending());
  assert.equal(await page.evaluate(request => window.draftFixture.retainPending(request), identity), true);
  await peer.waitForFunction(() => window.draftFixture.pendingNotifications() > 0);
  const expected = {
    ...identity,
    revision: 1,
    status: 'pending',
    input: '  Pending فارسی\r\n日本語 👩🏽‍💻  ',
    images: ['first', 'other'],
    docs: ['selected-document'],
    attachments: [{ sourceId: 'selected-file', name: 'selected.pdf' }],
    snapshot: '{"blocks":["selected"]}',
    html: '<div>selected</div>',
  };
  assert.deepEqual(await peer.evaluate(id => window.draftFixture.readPending(id), identity.id), expected);
  assert.deepEqual(await page.evaluate(() => window.draftFixture.read()), before);
  await reloadPeer();
  assert.deepEqual(await peer.evaluate(id => window.draftFixture.readPending(id), identity.id), expected);
  const claims = await Promise.all([page, peer].map(view => view.evaluate(id => window.draftFixture.claimPending(id, 1), identity.id)));
  assert.equal(claims.filter(result => result.ok).length, 1);
  assert.equal(claims.find(result => !result.ok).error, 'AIPendingConflictError');
  const claim = claims.find(result => result.ok).claim;
  await reloadPeer();
  assert.deepEqual(await peer.evaluate(id => window.draftFixture.readPending(id), identity.id), { ...expected, revision: 2, status: 'uncertain' });
  assert.deepEqual(await peer.evaluate(id => window.draftFixture.claimPending(id, 2), identity.id), { ok: false, error: 'AIPendingConflictError' });
  await peer.evaluate(() => window.draftFixture.select('account-b'));
  assert.deepEqual(await peer.evaluate(() => window.draftFixture.listPending()), []);
  assert.deepEqual(await peer.evaluate(id => window.draftFixture.claimPending(id, 2), identity.id), { ok: false, error: 'AIPendingConflictError' });
  await peer.evaluate(() => window.draftFixture.select('account-a'));
  await peer.evaluate(value => window.draftFixture.releasePending(value), claim);
  const next = await page.evaluate(id => window.draftFixture.claimPending(id, 3), identity.id);
  assert.equal(next.ok, true);
  await page.evaluate(value => window.draftFixture.acknowledgePending(value), next.claim);
  assert.deepEqual(await peer.evaluate(() => window.draftFixture.listPending()), []);
  assert.equal(await peer.evaluate(request => window.draftFixture.retainPending(request), identity), false);
  assert.deepEqual(await page.evaluate(() => window.draftFixture.read()), before);
  return {
    pendingFullPayloadReopened: true,
    pendingComposerUnchanged: true,
    pendingCrossTabNotification: true,
    pendingSingleClaim: true,
    pendingUncertaintySurvivesReload: true,
    pendingAccountIsolation: true,
    pendingAcknowledgedReplayRejected: true,
  };
}

export async function checkPendingReview(page, output, engine) {
  const before = await page.evaluate(() => window.draftFixture.read());
  await page.evaluate(() => window.draftFixture.unrelatedComposer());
  const composer = await page.evaluate(() => window.draftFixture.composer());
  const request = await page.evaluate(() => window.draftFixture.requestSend('Browser reviewed request'));
  assert(request?.id);
  const panel = page.getByTestId('pending-ai-requests');
  const openPanel = async () => {
    const summary = panel.getByText('Pending AI requests (1)', { exact: true });
    await summary.waitFor();
    if (!await panel.locator('details').evaluate(details => details.open)) await summary.click();
  };
  await openPanel();
  await panel.getByRole('button', { name: 'Review request', exact: true }).click();
  let dialog = page.getByRole('dialog', { name: 'Review request', exact: true });
  assert.equal(await dialog.getByLabel('Message', { exact: true }).inputValue(), 'Browser reviewed request');
  assert.equal(await dialog.getByLabel('Selected HTML (text only)', { exact: true }).inputValue(), '<script>inert review HTML</script>');
  assert.equal(await dialog.locator('script').count(), 0);
  await dialog.locator('img').evaluate(image => image.decode());
  const bodyBounds = await dialog.locator('.pending-request-body').boundingBox();
  const footerBounds = await dialog.locator('footer').boundingBox();
  assert(bodyBounds && footerBounds && bodyBounds.y + bodyBounds.height <= footerBounds.y + 1);
  for (const action of await dialog.locator('footer button').all()) {
    const bounds = await action.boundingBox();
    assert(bounds && bounds.width >= 44 && bounds.height >= 44);
  }
  assert.equal((await page.evaluate(() => window.draftFixture.sendStats())).sendCount, 0);
  await page.screenshot({ path: join(output, `${engine}-pending-review.png`) });
  await dialog.locator('img').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(output, `${engine}-pending-review-bottom.png`) });
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal((await page.evaluate(() => window.draftFixture.listPending())).length, 1);
  await panel.getByRole('button', { name: 'Review request', exact: true }).click();
  dialog = page.getByRole('dialog', { name: 'Review request', exact: true });
  await dialog.getByRole('button', { name: 'Send reviewed request', exact: true }).click();
  await page.waitForFunction(async () => (await window.draftFixture.listPending()).length === 0);
  const stats = await page.evaluate(() => window.draftFixture.sendStats());
  assert.equal(stats.sendCount, 1);
  assert.equal(stats.normalCompletions, 0);
  assert.deepEqual(stats.lastSend.scopeSelectors, [{ kind: 'document', id: 'reviewed-document', name: undefined }]);
  assert.deepEqual(stats.lastSend.focusSelectors, []);
  assert.equal(stats.lastSend.attachmentCount, 2);
  assert.equal(stats.lastSend.liveEditorContext, null);
  assert.deepEqual(await page.evaluate(() => window.draftFixture.read()), before);
  assert.deepEqual(await page.evaluate(() => window.draftFixture.composer()), composer);
  await page.evaluate(() => window.draftFixture.requestSend('Browser interrupted request', true));
  await openPanel();
  await panel.getByRole('button', { name: 'Review request', exact: true }).click();
  await page.getByRole('dialog', { name: 'Review request', exact: true }).getByRole('button', { name: 'Send reviewed request', exact: true }).click();
  await page.waitForFunction(() => window.draftFixture.sendStats().sendCount === 2 && window.draftFixture.sendStats().status === 'error');
  await panel.getByText(/Delivery status is unknown/).waitFor();
  assert.equal((await page.evaluate(() => window.draftFixture.listPending()))[0].status, 'uncertain');
  assert.equal((await page.evaluate(() => window.draftFixture.sendStats())).sendCount, 2);
  assert.equal(await panel.getByRole('button', { name: 'Review request', exact: true }).count(), 0);
  assert.deepEqual(await page.evaluate(() => window.draftFixture.read()), before);
  await page.screenshot({ path: join(output, `${engine}-pending-uncertain.png`) });
  return { pendingReviewUi: true, pendingExplicitSend: true, pendingAcknowledgedUiRemoval: true, pendingTransportFailureRetained: true, syntheticChatTransport: true };
}
