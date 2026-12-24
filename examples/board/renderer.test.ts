import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorkspace, releaseFromDirectory } from "@affine-ext/test-kit";

const id = "org.example.board";

test("notes move between columns, views are saved and follow rights", async (t) => {
  const lab = await createWorkspace({
    dom: true,
    docs: { doc: { title: "Plan" }, other: { title: "Recipes" } },
  });
  t.after(() => lab.dispose());
  const editor = await lab.editor("A");
  await editor.install(await releaseFromDirectory(import.meta.dirname));
  const page = await editor.mount(`${id}.board`);
  const { element } = page;
  const column = (name: string) =>
    [...element.querySelectorAll("section")].find(
      (item) => item.querySelector("h3")?.textContent === name,
    )!.textContent!;
  const button = (name: string) =>
    [...element.querySelectorAll("button")].find(
      (item) => item.textContent === name,
    )!;
  await editor.ui.waitFor(() => column("No status").includes("Recipes"));

  editor.permissions.answer(true);
  button("Add a Status property").click();
  const status = await editor.ui.waitFor(() =>
    element.querySelector<HTMLSelectElement>(
      'select[aria-label="Status of Plan"]:not([disabled])',
    ),
  );
  status.value = "Doing";
  status.dispatchEvent(new Event("change", { bubbles: true }));
  await editor.ui.waitFor(() => column("Doing").includes("Plan"));

  page.update({ params: { filter: "rec" } });
  await editor.ui.waitFor(() => !column("Doing").includes("Plan"));
  button("Save view").click();
  await editor.ui.waitFor(() => button("rec"));
  page.update({ params: {} });
  await editor.ui.waitFor(() => column("Doing").includes("Plan"));

  // A member who can only read gets no way to save.
  editor.setWritable(false);
  await editor.ui.waitFor(() => button("Save view").disabled);
  editor.setWritable(true);
  await editor.ui.waitFor(() => !button("Save view").disabled);

  await editor.runCommand(`${id}.reset`);
  await editor.ui.waitFor(() => !button("rec"));
  page.dispose();
});
