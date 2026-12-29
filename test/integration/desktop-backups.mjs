import assert from "node:assert/strict";
import { constants } from "node:fs";
import {
  copyFile,
  mkdir,
  mkdtemp,
  realpath,
  rmdir,
  stat,
  unlink,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";

let installed;

// Only the isolated, unsigned local test profile installs this OS dialog shim.
// The native helper still selects, validates, saves and reopens the real DB.
export async function installBackupDialogs(electronApplication) {
  assert(!installed);
  const profile = await electronApplication.evaluate(({ app }) => ({
    home: process.env.HOME,
    config: process.env.XDG_CONFIG_HOME,
    session: app.getPath("sessionData"),
  }));
  assert.match(
    profile.home,
    /\/packages\/frontend\/apps\/electron\/e2e-ext-[a-zA-Z0-9]{6}$/,
  );
  assert.equal(profile.home, profile.config);
  const isolated = await realpath(profile.home);
  const location = await realpath(profile.session);
  assert(
    location.startsWith(isolated + sep),
    "Expected an isolated desktop session",
  );
  const root = await mkdtemp(join(tmpdir(), "affine-synthetic-backup-"));
  const file = join(root, "گزارش.affine");
  let archive, archiveFile, createdRoot;
  const remove = (file) =>
    unlink(file).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  const session = await electronApplication.evaluate(
    ({ app, dialog }, { file, expected }) => {
      if (app.getPath("sessionData") !== expected)
        throw new Error("Desktop profile changed");
      if (globalThis.__backupPicker)
        throw new Error("Backup picker already installed");
      const state = (globalThis.__backupPicker = {
        save: dialog.showSaveDialog,
        open: dialog.showOpenDialog,
        mode: "normal",
      });
      const check = (args) => {
        const o = args.at(-1);
        if (
          !o?.filters?.some((f) => f.extensions.includes("affine")) ||
          !o.title.includes(" · ")
        )
          throw new Error("Unexpected backup dialog");
      };
      dialog.showSaveDialog = async (...args) => {
        check(args);
        return { canceled: false, filePath: file };
      };
      dialog.showOpenDialog = async (...args) => {
        check(args);
        if (state.mode === "cancel") return { canceled: true, filePaths: [] };
        return {
          canceled: false,
          filePaths: [state.mode === "skip" ? file + ".txt" : file],
        };
      };
      return app.getPath("sessionData");
    },
    { file, expected: profile.session },
  );
  installed = {
    file,
    mode: (mode) =>
      electronApplication.evaluate((_, value) => {
        globalThis.__backupPicker.mode = value;
      }, mode),
    async seed(id) {
      assert.match(id, /^[a-zA-Z0-9_~-]{1,512}$/);
      const base = join(session, "deleted-workspaces");
      try {
        await mkdir(base);
        createdRoot = base;
      } catch (error) {
        if (error.code !== "EEXIST") throw error;
      }
      assert.equal(
        await realpath(base),
        join(await realpath(session), "deleted-workspaces"),
      );
      const path = join(base, id);
      await mkdir(path);
      archive = path;
      const copy = join(path, "storage.db");
      await copyFile(file, copy, constants.COPYFILE_EXCL);
      archiveFile = copy;
      return copy;
    },
  };
  return async () => {
    installed = undefined;
    try {
      await electronApplication.evaluate(({ dialog }) => {
        const state = globalThis.__backupPicker;
        dialog.showSaveDialog = state.save;
        dialog.showOpenDialog = state.open;
        delete globalThis.__backupPicker;
      });
    } finally {
      if (archiveFile) {
        for (const suffix of ["-wal", "-shm", ""])
          await remove(archiveFile + suffix);
      }
      if (archive) await rmdir(archive);
      if (createdRoot) await rmdir(createdRoot);
      await remove(file);
      await rmdir(root);
    }
  };
}

export async function testDesktopBackups(page, expect, mobile, fa) {
  await page.bringToFront();
  assert(
    await page.evaluate(() => capabilityFixture.desktopBackupsSupported()),
  );
  const timeout = 30000;
  const state = (id) =>
    page.evaluate((value) => capabilityFixture.desktopBackupState(value), id);
  const { platform, current } = await state();
  const begin = (action) =>
    page.evaluate((key) => capabilityFixture.beginDesktopBackup(key), action);
  const done = async () => {
    await expect
      .poll(async () => !!(await state()).result, { timeout })
      .toBe(true);
    return (await state()).result;
  };
  if (platform !== "desktop" || current.kind !== "local") {
    const actions =
      platform === "desktop"
        ? ["export"]
        : ["settings", "export", "import", "recover"];
    for (const action of actions) {
      await begin(action);
      assert.equal((await done()).code, "unavailable", action);
    }
    return;
  }
  assert(!mobile && installed, "Use the isolated desktop-backups profile");
  const labels = fa
    ? {
        export: "ذخیرهٔ پشتیبان فضای کاری",
        import: "درون‌ریزی پشتیبان فضای کاری",
        recover: "بازیابی فضای کاری بایگانی‌شده",
        choose: "انتخاب فضای کاری بایگانی‌شده",
        settings: "فضاهای کاری آرشیو شده",
      }
    : {
        export: "Save workspace backup",
        import: "Import workspace backup",
        recover: "Recover archived workspace",
        choose: "Choose an archived workspace",
        settings: "Archived workspaces",
      };
  const waitFor = async (dialog) => {
    await expect
      .poll(
        async () => {
          if (await dialog.isVisible()) return "ready";
          return (await state()).result ?? "waiting";
        },
        { timeout },
      )
      .toBe("ready");
  };
  const review = async (action) => {
    const dialog = page.getByRole("alertdialog", { name: labels[action] });
    await waitFor(dialog);
    await expect(dialog).toContainText(
      action === "recover" ? current.id : "گزارش.affine",
    );
    const accept = dialog.locator(".ext-accept");
    await accept.evaluate((button) => button.click());
    await expect(dialog).toBeVisible();
    return accept;
  };
  const completed = async () => {
    const result = await done();
    assert.equal(result.value?.status, "completed", JSON.stringify(result));
    assert.deepEqual(result.value.skipped, []);
    const id = result.value.newWorkspaceId;
    const after = await state();
    assert.deepEqual(after.current, current);
    assert.deepEqual(after.stages, [
      "checking",
      "selecting",
      "review",
      "writing",
      "done",
    ]);
    if (id) {
      assert.notEqual(id, current.id);
      await expect
        .poll(async () => (await state(id)).known, { timeout })
        .toEqual({ id, open: false, kind: "local" });
    }
    return id;
  };
  await begin("settings");
  assert.deepEqual(await done(), { value: "opened" });
  const settings = page.getByTestId("setting-modal");
  await expect(settings.getByTestId("backup-title")).toContainText(
    labels.settings,
  );
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0, { timeout });

  await installed.mode("cancel");
  await begin("import");
  assert.deepEqual(await done(), {
    value: { status: "cancelled", skipped: [] },
  });
  await installed.mode("skip");
  await begin("import");
  assert.deepEqual(await done(), {
    value: { status: "skipped", skipped: ["unsupported-file"] },
  });
  await installed.mode("normal");

  await begin("export");
  await review("export");
  await page.keyboard.press("Escape");
  assert.deepEqual(await done(), {
    value: { status: "cancelled", skipped: [] },
  });
  await assert.rejects(stat(installed.file), { code: "ENOENT" });

  await begin("export");
  await (await review("export")).click();
  assert.equal(await completed(), undefined);
  const size = (await stat(installed.file)).size;
  assert(size > 0);

  await begin("import");
  await review("import");
  await page.evaluate(() => capabilityFixture.cancelDesktopBackup());
  assert.equal((await done()).code, "AbortError");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await begin("import");
  await (await review("import")).click();
  const imported = await completed();
  assert(imported);
  const archive = await installed.seed(current.id);
  await begin("recover");
  const chooser = page.getByRole("dialog", { name: labels.choose });
  await waitFor(chooser);
  const row = chooser.getByRole("button").filter({ hasText: current.id });
  await row.evaluate((button) => button.click());
  await expect(chooser).toBeVisible();
  await row.click();
  await (await review("recover")).click();
  const recovered = await completed();
  assert(recovered && recovered !== imported);
  assert.equal((await stat(archive)).size, size);
  assert.equal((await stat(installed.file)).size, size);
}
