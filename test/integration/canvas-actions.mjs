import assert from "node:assert/strict";

export async function testCanvasActions(page, expect, mobile, fa, touch = b => b.tap()) {
  assert(await page.evaluate(() => capabilityFixture.boardSupported()));
  const cloud = await page.evaluate(() => capabilityFixture.workspace().kind === "cloud");
  const ready = ids => expect.poll(() =>
    page.evaluate(ids => capabilityFixture.containsNotes(ids), ids), {timeout: 30000}).toBe(true);
  if (cloud) await ready([]);
  const {id, box, frames} = await page.evaluate(() => capabilityFixture.newBoardActions());
  if (cloud) await ready([id]);
  await page.evaluate(id => capabilityFixture.openBoardActions(id), id);
  await expect.poll(() => page.evaluate(([id,key]) =>
    capabilityFixture.boardMounted(id,key), [id,box]), {timeout: 20000}).toBe(true);
  const state = await page.evaluate(() => capabilityFixture.setBoardActions());
  assert.equal(state.presentation, null);
  const events = () => page.evaluate(() => capabilityFixture.boardActionEvents());
  const last = async () => (await events()).changes.at(-1);
  await expect.poll(async () => (await last())?.changes, {timeout:10000}).toContain("initial");
  const select = async key => {
    await page.evaluate(key => capabilityFixture.selectBoardItem(key),key);
    await expect.poll(async () => (await last())?.state?.selection,{timeout:8500}).toEqual([key]);
  };
  const button = name => page.getByTestId("extension-canvas-" + name).first();
  const press = async (menu, choice) => {
    const control = button(menu);
    await expect(control).toBeVisible({timeout:8500});
    const toggle=control.locator("editor-icon-button").first();
    await toggle.scrollIntoViewIfNeeded();
    if (mobile) await touch(toggle);
    else await toggle.click();
    const item = page.getByTestId("extension-canvas-" + menu + "-org.example.capability-consumer.board." + choice).first();
    await expect(item).toBeVisible({timeout:5000});
    await item.scrollIntoViewIfNeeded();
    if (mobile) await touch(item);
    else await item.click();
  };
  await select(box);
  console.log("Checking selection menu");
  await expect(button("frame")).not.toBeVisible();
  await press("selection", "shape");
  await expect.poll(async () => (await events()).calls).toEqual([{ action:"shape", ids:[box], docId:id }]);
  await select(frames[0]);
  await expect(button("selection")).not.toBeVisible();
  await press("frame", "frame");
  await expect.poll(async () => (await events()).calls.at(-1)).toEqual({ action:"frame", ids:[frames[0]], docId:id });
  await select(box);
  for (const accept of [false, true]) {
    await press("export","image");
    const dialog = page.getByRole("alertdialog", { name: /Give this extension|یک نسخه/ });
    await expect(dialog).toBeVisible({timeout:10000});
    for (const item of ["شکل‌ها", "تصویر انتخاب", "PNG", box]) await expect(dialog).toContainText(item);
    assert.equal((await events()).calls.length,2);
    if (!accept) {
      if (mobile) await touch(dialog.locator(".ext-close"));
      else await page.keyboard.press("Escape");
    } else {
      const approve = dialog.getByRole("button", { name:fa?"دادن نسخه":"Give copy",exact:true});
      await approve.scrollIntoViewIfNeeded();
      if (mobile) await touch(approve);
      else await approve.press("Enter");
    }
    await expect(dialog).not.toBeVisible();
    if (!accept) assert.equal((await events()).calls.length,2);
  }
  await expect.poll(async () => (await events()).calls.length,{timeout:18000}).toBe(3);
  const image = (await events()).calls[2];
  assert.deepEqual(image.ids,[box]);
  assert.equal(image.type,"image/png");
  assert.deepEqual(image.header,[137,80,78,71,13,10,26,10]);
  assert(image.size > 100);
  const first = await page.evaluate(ids => capabilityFixture.presentBoard(ids), frames);
  assert.equal(first, frames[0]);
  await expect.poll(async () => (await last())?.state?.presentation?.frameId,{timeout:8000}).toBe(frames[0]);
  assert((await events()).changes.some(row=>row.changes?.includes("present")));
  assert(await page.evaluate(() => capabilityFixture.stepBoard()));
  await expect.poll(async () => (await last())?.state?.presentation?.frameId,{timeout:8000}).toBe(frames[1]);
  await page.evaluate(() => capabilityFixture.endBoard());
  await expect.poll(async () => (await events()).changes.some(row => row.changes?.includes("end")),{timeout:8000}).toBe(true);
  await expect.poll(() => page.evaluate(async () => (await capabilityFixture.getBoardState()).presentation)).toBeNull();
  await select(box);
  await expect(button("selection")).toBeVisible();
  await page.evaluate(() => capabilityFixture.stopBoardActions());
  await expect(button("selection")).not.toBeVisible();
  await expect(button("export")).not.toBeVisible();
  console.log("Verified canvas actions, selection export and presentation");
}
