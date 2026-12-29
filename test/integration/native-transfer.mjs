import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function testNativeTransfer(
  page,
  expect,
  mobile,
  fa,
  touch = (b) => b.tap(),
) {
  await page.bringToFront();
  assert(
    await page.evaluate(() => capabilityFixture.nativeTransferSupported()),
  );
  const { cloud, platform } = await page.evaluate(() => ({
    cloud: capabilityFixture.workspace().kind === "cloud",
    platform: capabilityFixture.transferPlatform(),
  }));
  const browser = platform === "web" || platform === "mobile";
  const ready = async (ids) => {
    if (cloud) {
      await expect
        .poll(
          () =>
            page.evaluate((ids) => capabilityFixture.containsNotes(ids), ids),
          { timeout: 30000 },
        )
        .toBe(true);
    }
  };
  await ready([]);
  const { id, first, sourceId } = await page.evaluate(() =>
    capabilityFixture.newTransferPage(),
  );
  await ready([id]);
  const source = () =>
    page.evaluate((id) => capabilityFixture.transferContent(id), id);
  const original = await source();
  const labels = fa
    ? {
        import: ["این بایگانی وارد شود؟", "وارد کردن"],
        print: ["این صفحه چاپ شود؟", "باز کردن پنجرهٔ چاپ"],
        export: ["از این صفحه خروجی گرفته شود؟", "گرفتن خروجی"],
      }
    : {
        import: ["Import this archive?", "Import"],
        print: ["Print this page?", "Open print dialog"],
        export: ["Export this page?", "Export"],
      };
  const phases = () =>
    page.evaluate(() =>
      capabilityFixture.transferProgress().map((step) => step.phase),
    );
  const result = () => page.evaluate(() => window.nativeTransferResult);
  const begin = (format, cancelAt) =>
    page.evaluate(
      ({ id, format, cancelAt }) => {
        window.nativeTransferDone = false;
        const pending =
          format === "import"
            ? capabilityFixture.importNativeArchive()
            : capabilityFixture.exportNativePage(id, format, cancelAt);
        window.nativeTransferResult = pending
          .catch((e) => ({
            code: e.name === "AbortError" ? e.name : (e.code ?? e.name),
            message: e.message,
          }))
          .finally(() => (window.nativeTransferDone = true));
      },
      { id, format, cancelAt },
    );

  const review = async (format, accept = true) => {
    await page.waitForFunction(
      () =>
        window.nativeTransferDone ||
        document.querySelector('[role="alertdialog"]'),
      null,
      { timeout: 35000 },
    );
    if (await page.evaluate(() => window.nativeTransferDone))
      assert.fail(
        format +
          " missing review " +
          JSON.stringify(await result()) +
          " " +
          JSON.stringify(await phases()),
      );
    const [title, label] = labels[format] ?? labels.export;
    const dialog = page.getByRole("alertdialog", { name: title });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("Transfer · یادداشت");
    if (format === "import")
      await expect(dialog).toContainText("roundtrip.bs.zip");
    if (format === "archive")
      await expect(dialog).toContainText("AFFiNE .bs.zip");
    if (format === "pdf" || format === "png")
      await expect(dialog).toContainText(format.toUpperCase());
    const button = accept
      ? dialog.getByRole("button", { name: label, exact: true })
      : dialog.locator(".ext-close");
    await button.scrollIntoViewIfNeeded();
    if (mobile) await touch(button);
    else if (accept) await button.press("Enter");
    else await page.keyboard.press("Escape");
    const out = await result();
    await expect(dialog).toHaveCount(0);
    return out;
  };

  await begin("pdf");
  assert.deepEqual(await review("pdf", false), { status: "cancelled" });
  assert.deepEqual(await phases(), ["checking", "reading", "review"]);
  let archive;
  for (const format of ["png", "pdf", "archive"]) {
    // Desktop and phone apps would launch real system dialogs. Exercise
    // conversion and cancellation at the last pre-dispatch progress step.
    await begin(format, browser ? undefined : "saving");
    const download = browser
      ? page.waitForEvent("download", { timeout: 35000 }).catch(() => null)
      : null;
    const out = await review(format);
    if (!browser) {
      assert.equal(out.code, "AbortError", format + " " + JSON.stringify(out));
      assert.equal((await phases()).at(-1), "saving");
      continue;
    }
    assert.equal(
      out.status,
      "started",
      format + " " + JSON.stringify(out) + " " + JSON.stringify(await phases()),
    );
    assert.equal(out.format, format);
    assert.deepEqual(
      out.warnings,
      format === "archive"
        ? ["page-archive", "extension-records"]
        : format === "pdf"
          ? ["visual-layout", "rasterized-pdf"]
          : ["visual-layout"],
    );
    assert.deepEqual(await phases(), [
      "checking",
      "reading",
      "review",
      "rendering",
      "saving",
      "complete",
    ]);
    const file = await download;
    assert(file, format + " missing download");
    assert.equal(await file.failure(), null);
    const suffix = format === "archive" ? ".bs.zip" : "." + format;
    assert(file.suggestedFilename().endsWith(suffix));
    const data = await readFile(await file.path());
    if (format === "png") {
      assert.deepEqual(
        [...data.subarray(0, 8)],
        [137, 80, 78, 71, 13, 10, 26, 10],
      );
      assert(data.readUInt32BE(16) >= 816 && data.readUInt32BE(20) > 96);
      assert(data.length > 1000);
    } else if (format === "pdf") {
      assert.equal(data.subarray(0, 5).toString(), "%PDF-");
      assert(data.length > 1000);
    } else {
      assert.equal(data.subarray(0, 2).toString(), "PK");
      archive = data;
    }
  }
  const transferFrame = 'iframe[sandbox="allow-same-origin allow-modals"]';
  await expect(page.locator("iframe[data-native-transfer]")).toHaveCount(0);
  if (platform === "android" || platform === "ios") {
    await begin("print");
    assert.equal((await result()).code, "unavailable");
  } else {
    // Only the test driver replaces the print call in the isolated document.
    // The host and the SDK fixture use the same path as an actual user.
    await page.evaluate((selector) => {
      const body = document.body;
      const append = body.append;
      window.printedNativePages = [];
      body.append = function (...nodes) {
        append.apply(this, nodes);
        for (const node of nodes) {
          if (!(node instanceof HTMLIFrameElement) || !node.matches(selector))
            continue;
          const view = node.contentWindow;
          const print = () => {
            window.printedNativePages.push({
              text: view.document.body.textContent,
              links: view.document.querySelectorAll(
                "a[href],iframe,script,object,embed",
              ).length,
            });
            window.dispatchEvent(new Event("afterprint"));
          };
          try {
            Object.defineProperty(view, "print", {
              value: print,
              configurable: true,
            });
            if (view.print !== print) throw new Error("Print stub failed");
          } catch (error) {
            node.remove();
            throw error;
          }
        }
      };
      window.endNativePrintTest = () => {
        delete body.append;
      };
    }, transferFrame);
    try {
      await begin("print");
      const out = await review("print");
      assert.deepEqual(out, {
        status: "started",
        format: "print",
        warnings: ["visual-layout"],
      });
      const printed = await page.evaluate(() => window.printedNativePages);
      assert.equal(printed.length, 1);
      assert(printed[0].text.includes("Native page sample"));
      assert(printed[0].text.includes("عبارت فارسی ۴۲"));
      assert.match(printed[0].text, /☑\s*Ready/);
      assert.match(printed[0].text, /☐\s*Pending/);
      assert.equal(printed[0].links, 0);
      await expect(page.locator("iframe[data-native-transfer]")).toHaveCount(0);
    } finally {
      await page.evaluate(() => window.endNativePrintTest());
    }
  }
  if (browser) {
    for (const accept of [false, true]) {
      const picker = page.waitForEvent("filechooser", { timeout: 12000 });
      await begin("import");
      const input = await picker;
      assert(!input.isMultiple());
      await input.setFiles({
        name: "roundtrip.bs.zip",
        mimeType: "application/zip",
        buffer: archive,
      });
      const outcome = await review("import", accept);
      if (!accept) {
        assert.deepEqual(outcome, { status: "cancelled" });
        continue;
      }
      assert.equal(outcome.status, "imported", JSON.stringify(outcome));
      assert.deepEqual(outcome.warnings, ["extension-records"]);
      assert.deepEqual(await phases(), [
        "choosing",
        "checking",
        "reading",
        "review",
        "importing",
        "saving",
        "complete",
      ]);
      assert.equal(outcome.docIds.length, 1);
      const [copy] = outcome.docIds;
      assert.notEqual(copy, id);
      await ready([copy]);
      const rows = await page.evaluate(
        (key) => capabilityFixture.transferContent(key),
        copy,
      );
      const line = rows.find((row) => row.text === "Native page sample");
      assert(line && line.id !== first);
      assert.equal(line.textRuns[0].attributes.bold, true);
      assert.equal(line.records.stored, "مقدار");
      assert(rows.some((row) => row.text === "عبارت فارسی ۴۲"));
      assert.equal(
        rows.find((row) => row.props.name === "نسخه.txt").props.sourceId,
        sourceId,
      );
    }
  }
  assert.deepEqual(await source(), original);
}
