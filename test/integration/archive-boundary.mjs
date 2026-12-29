import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/** Synthetic data in disposable QA profiles only. Browser paths use real
 * downloads and file inputs. The desktop and emulator paths capture just
 * this file at the OS boundary and offer its bytes back to the real parser. */
export async function archiveBoundary(page, platform, suffix) {
  const browser = ["mobile", "web"].includes(platform);
  if (!browser) {
    assert(["desktop", "android"].includes(platform));
    await page.evaluate(
      async ({ platform, suffix }) => {
        if (window.__extensionArchive)
          throw new Error("Overlapping archive tests");
        const state = (window.__extensionArchive = {});
        const anchor = HTMLAnchorElement.prototype;
        const input = HTMLInputElement.prototype;
        const download = anchor.click;
        const select = input.click;
        const cap = window.Capacitor;
        const native = cap?.nativePromise;
        state.cleanup = () => {
          anchor.click = download;
          input.click = select;
          if (platform === "android" && cap) cap.nativePromise = native;
          delete window.__extensionArchive;
        };
        try {
          input.click = function () {
            if (this.type !== "file" || this.accept !== suffix)
              return select.call(this);
            if (!(state.file instanceof File))
              throw new Error("Missing archive bytes");
            Object.defineProperty(this, "files", { value: [state.file] });
            this.dispatchEvent(new Event("change"));
          };
          if (platform === "desktop") {
            anchor.click = function () {
              if (!this.download.endsWith(suffix)) return download.call(this);
              if (!this.href.startsWith("blob:"))
                throw new Error("Unexpected archive URL");
              const name = this.download;
              state.pending = fetch(this.href)
                .then((response) => response.blob())
                .then((blob) => {
                  state.file = new File([blob], name, { type: blob.type });
                });
            };
            return;
          }
          if (!cap?.Plugins?.FileSaver || !native)
            throw new Error("Missing emulator file bridge");
          const id = crypto.randomUUID();
          let name = "",
            chunks = [];
          cap.nativePromise = async function (plugin, method, args) {
            if (plugin !== "FileSaver") return native.apply(this, arguments);
            if (method === "begin") {
              if (!args.name.endsWith(suffix))
                throw new Error("Unexpected staged file");
              name = args.name;
              chunks = [];
              return { id };
            }
            if (args.id !== id) throw new Error("Unexpected staged identifier");
            if (method === "discard") {
              chunks = [];
              return;
            }
            if (method === "append") {
              chunks.push(
                Uint8Array.from(atob(args.data), (c) => c.charCodeAt(0)),
              );
              return;
            }
            if (method === "save") {
              state.file = new File(chunks, name, {
                type: "application/octet-stream",
              });
              return { saved: true };
            }
            throw new Error("Unexpected FileSaver operation");
          };
          // Prove the registration resolves through the replacement before
          // allowing any save call. begin/discard cannot open a dialog.
          const probe = await cap.Plugins.FileSaver.begin({
            name: "probe" + suffix,
            mimeType: "application/octet-stream",
          });
          if (probe.id !== id) {
            cap.nativePromise = native;
            await cap.Plugins.FileSaver.discard({ id: probe.id });
            throw new Error("Emulator file saver bypassed the probe");
          }
          await cap.Plugins.FileSaver.discard({ id });
        } catch (error) {
          state.cleanup();
          throw error;
        }
      },
      { platform, suffix },
    );
  }
  let pending;
  return {
    arm() {
      if (browser) pending = page.waitForEvent("download", { timeout: 60000 });
    },
    async read(accepted) {
      assert.equal(
        accepted.status,
        platform === "android" ? "saved" : "started",
      );
      if (browser) {
        const file = await pending;
        assert.equal(await file.failure(), null);
        assert(file.suggestedFilename().endsWith(suffix));
        const bytes = await readFile(await file.path());
        assert.equal(bytes.length, accepted.bytes);
        return bytes;
      }
      const result = await page.evaluate(async () => {
        const state = window.__extensionArchive;
        await state.pending;
        const { file } = state;
        if (!file || file.size > 8 * 1024 * 1024)
          throw new Error("Unexpected archive capture");
        const data = new Uint8Array(await file.arrayBuffer());
        let text = "";
        for (let i = 0; i < data.length; i += 65536)
          text += String.fromCharCode(...data.slice(i, i + 65536));
        return { name: file.name, data: btoa(text) };
      });
      assert(result.name.endsWith(suffix));
      const bytes = Buffer.from(result.data, "base64");
      assert.equal(bytes.length, accepted.bytes);
      return bytes;
    },
    async choose(bytes, begin) {
      if (!browser) return begin();
      const picker = page.waitForEvent("filechooser");
      await begin();
      await (
        await picker
      ).setFiles({
        name: "sample" + suffix,
        mimeType: "application/octet-stream",
        buffer: bytes,
      });
    },
    async cleanup() {
      if (!browser)
        await page.evaluate(() => window.__extensionArchive?.cleanup());
    },
  };
}
