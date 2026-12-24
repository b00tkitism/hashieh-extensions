// Runs the built plugin against the real extension host, without the app.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@affine-ext/test-kit";

test("the view lists the notes and filters them", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    docs: { doc: { title: "Plan" }, other: { title: "Recipes" } },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  const page = await editor.mount("__ID__.notes");
  const titles = () =>
    [...page.element.querySelectorAll("li")].map((item) => item.textContent);
  assert.deepEqual(titles().sort(), ["Plan", "Recipes"]);
  const field = page.element.querySelector("input");
  page.update({ params: { filter: "rec" } });
  assert.deepEqual(titles(), ["Recipes"]);
  assert.equal(page.title, "Notes: rec");
  assert.equal(page.element.querySelector("input"), field);
  page.dispose();
});
