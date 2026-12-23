import { cannot, show, type Area } from "./common";

const sample = () => new Blob(["Saved by the showcase\n"], { type: "text/plain" });

export const files: Area = {
  id: "files",
  title: "Files and clipboard",
  demos: [
    {
      id: "files.clipboard",
      title: "Copy and paste",
      sentence: "A plugin can copy text or pictures and read what you copied.",
      covers: [
        "PluginContext.clipboard",
        "ClipboardAccess.writeText",
        "ClipboardAccess.readText",
        "ClipboardAccess.write",
        "ClipboardAccess.read",
      ],
      async run({ ctx }) {
        await ctx.clipboard.writeText("Copied by the showcase");
        const text = await ctx.clipboard.readText();
        await ctx.clipboard.write({ text: "Rich copy", html: "<b>Rich</b>" });
        const content = await ctx.clipboard.read();
        return `Read back "${text}", then "${content.text}" with ${content.images.length} picture(s).`;
      },
    },
    {
      id: "files.pick",
      title: "Choose files",
      sentence: "A plugin can ask you for files or a whole folder.",
      covers: ["PluginContext.files", "Files.pick", "Files.pickDirectory"],
      async run({ ctx, say, signal }) {
        const chosen = await ctx.files.pick({ multiple: true, signal });
        say(`You chose: ${show(chosen.map((f) => f.name))}.`);
        const folder = await ctx.files.pickDirectory({ signal });
        return folder === "unsupported"
          ? "This app cannot choose folders."
          : `The folder has ${folder.length} file(s).`;
      },
    },
    {
      id: "files.save",
      title: "Save, share and keep writing a file",
      sentence:
        "A plugin can save a file for you, share it, or keep writing to one you chose.",
      covers: [
        "Files.save",
        "Files.save().signal",
        "Files.save().onProgress",
        "Files.share",
        "Files.openForWrite",
        "WritableFile.name",
        "WritableFile.write",
        "WritableFile.dispose",
      ],
      async run({ ctx, say, signal }) {
        const limit = AbortSignal.any([signal, AbortSignal.timeout(15000)]);
        const saved = await ctx.files.save("showcase.txt", sample(), {
          signal: limit,
          onProgress: (done) => ctx.log.info(done),
        });
        say(`Saving: ${saved}.`);
        say(`Sharing: ${await ctx.files.share("showcase.txt", sample())}.`);
        const file = await ctx.files.openForWrite("showcase-log.txt", {
          signal: limit,
        });
        if (file === "cancelled" || file === "unsupported") {
          return `Writing to one file: ${file}.`;
        }
        await file.write(sample(), { signal: limit });
        const name = file.name;
        file.dispose();
        return name ? `Wrote ${name}.` : cannot("No file was chosen.");
      },
    },
  ],
};
