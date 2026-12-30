import assert from "node:assert/strict";

/** Same approved code, two workspaces with unrelated field sets, one additional reader. */
export async function testCustomFields({page, expect, mobile, fa, openDestination, openMember}) {
  const authorize = fa ? "اعمال دسترسی به رکوردها" : "Apply record access";
  const migrate = fa ? "ارتقای طرح" : "Upgrade schema";
  const call = (p, method, ...args) => p.evaluate(([method,...args]) =>
    capabilityFixture[method](...args), [method,...args]);
  const review = async (label, method, ...args) => {
    await page.evaluate(([method,...args]) => {
      window.fieldFinished = false;
      window.fieldResult = capabilityFixture[method](...args)
        .catch(error => ({failure: error.code ?? error.message}))
        .finally(() => {window.fieldFinished = true;});
    }, [method,...args]);
    await page.waitForFunction(() => window.fieldFinished || document.querySelector('[role="alertdialog"]'));
    const result = () => page.evaluate(() => window.fieldResult);
    if (await page.evaluate(() => window.fieldFinished))
      assert.fail("Missing " + method + " review " + (await result())?.failure);
    const dialog = page.getByRole("alertdialog");
    if (method === "reviewCustomFields") await expect(dialog).toContainText(args[1][0].custom.label);
    const button = dialog.getByRole("button", { name: label, exact: true });
    await button.scrollIntoViewIfNeeded();
    if (mobile) await button.tap();
    else await button.press("Enter");
    await expect(button).toHaveCount(0);
    return result();
  };
  const make = async (fields, changes) => {
    await expect.poll(() => call(page, "containsNotes", []), { timeout: 30000 }).toBe(true);
    const previous = await review(authorize, "approveRecordAccess", null);
    assert.equal(typeof previous, "string", JSON.stringify(previous));
    const {id, version} = await call(page, "seedCustomFields");
    const approved = await review(authorize, "reviewCustomFields", previous, fields);
    assert.equal(typeof approved, "string", JSON.stringify(approved));
    assert.notEqual(approved, previous);
    const refused = await page.evaluate(async ({previous, fields}) =>
      capabilityFixture.reviewCustomFields(previous, fields)
        .then(() => "accepted", error => error.code), {previous, fields});
    assert.equal(refused, "stale");
    assert.equal(await review(migrate, "migrateCustomFields"), "complete");
    const expected = { type: "sample", version: 2, fields };
    assert.deepEqual(await call(page, "loadCustomFields"), expected);
    const after = await call(page, "readCustomFields", id);
    assert.notEqual(after.version, version);
    assert.deepEqual(after.values, {title:"initial", code:id});
    assert.equal(await call(page, "editCustomFields", id, changes), "ok");
    return {id, expected, values: {...after.values, ...changes}};
  };
  const first = await make([{key:"units", kind:"number", custom:{label:"تعداد"}}], {units:17});
  const reader = await openMember();
  try {
    assert.deepEqual(await call(reader.page, "loadCustomFields"), first.expected);
    assert.deepEqual((await call(reader.page, "readCustomFields", first.id)).values, first.values);
    await openDestination();
    const second = await make([{key:"region", kind:"choice", options:["north","south"],
      custom:{label:"Region"}}], {region:"north"});
    assert.deepEqual((await call(page, "readCustomFields", second.id)).values, second.values);
    assert.deepEqual(await call(reader.page, "loadCustomFields"), first.expected);
    assert.deepEqual((await call(reader.page, "readCustomFields", first.id)).values, first.values);
  } finally {
    await reader.page.close();
  }
  console.log("Z04 same build, two independent field sets, stale decision, retained row and second reader passed");
}
