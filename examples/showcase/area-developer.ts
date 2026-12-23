import { AIError, PluginError } from "@affine-ext/api";

import { migrateSettings } from "./area-storage";
import {
  cannot,
  change,
  noteBlock,
  openPlayground,
  show,
  wait,
  type Area,
} from "./common";
import { registerViews, seen } from "./configure";

export const developer: Area = {
  id: "developer",
  title: "For developers",
  demos: [
    {
      id: "developer.plugins",
      title: "Work with other plugins",
      sentence:
        "A plugin can offer functions to other plugins and use theirs, if they are installed.",
      covers: [
        "PluginContext.plugins",
        "PluginServices.status",
        "PluginServices.onDidChange",
        "PluginServices.exports",
        "PluginServices.call",
        "PluginModule.activate",
        "PluginModule.configure",
      ],
      async run({ ctx, say, keep }) {
        // A plugin may only ask for those that its manifest names.
        const other = "org.example.live-counter";
        keep(ctx.plugins.onDidChange(other, (p) => ctx.log.info(p.status)));
        const found = ctx.plugins.status(other);
        say(`The example plugin "Live counter" is ${found.status}.`);
        if (found.status !== "available") {
          return cannot(
            "Install the Live counter example to see one plugin call another.",
          );
        }
        say(`It offers: ${show(ctx.plugins.exports(other))}.`);
        return `It answered ${show(await ctx.plugins.call(other, "count"))}.`;
      },
    },
    {
      id: "developer.embed",
      title: "Show web links and attached files inside notes",
      sentence:
        "A plugin can preview links to a site, and show attached files of its own type.",
      needs: ["workspace.write", "storage"],
      covers: [
        "ConfigureHost.registerEmbed",
        "ConfigureHost.registerEmbed().name",
        "ConfigureHost.registerEmbed().match",
        "ConfigureHost.registerEmbed().src",
        "ConfigureHost.registerEmbed().allow",
        "ConfigureHost.registerEmbed().width",
        "ConfigureHost.registerEmbed().height",
        "ConfigureHost.registerFileViewer",
        "ConfigureHost.registerFileViewer().name",
        "ConfigureHost.registerFileViewer().maxBytes",
        "ConfigureHost.registerFileViewer().mount",
      ],
      async run(t) {
        void registerViews;
        const doc = await openPlayground(t);
        const { blobs } = t.ctx.storage;
        const sourceId = await blobs.put(new Blob(["Hello from a file"]), {
          ref: "workspace",
        });
        change(doc, () => {
          doc.insertBlock(noteBlock(doc), {
            flavour: "affine:bookmark",
            props: { url: "https://example.com/showcase" },
          });
          doc.insertBlock(noteBlock(doc), {
            flavour: "affine:attachment",
            props: { sourceId, name: "hello.showcase", embed: true },
          });
        });
        await wait(1000);
        return `Added a link and a file to the playground. Use "Embed view" on the link. ${seen.viewer}`;
      },
    },
    {
      id: "developer.errors",
      title: "Errors and older settings",
      sentence:
        "For plugin authors: errors carry a reason, and old settings can be converted.",
      covers: [
        "PluginError.code",
        "AIError.code",
        "AIError.detail",
        "PluginModule.migrateSettings",
      ],
      run() {
        const errors = [
          new PluginError("limit", "Too much"),
          new AIError("rate_limited", "Slow down", { retryAfterMs: 50 }),
        ];
        const converted = migrateSettings({ greeting: 1 }, "0.1.0");
        const slow = errors[1] as AIError;
        const why = `${slow.code}, ${slow.detail ?? "no detail"}`;
        return `${errors.map((e) => `${e.name}: ${e.code}`).join(", ")} (${why}); converted: ${show(converted)}.`;
      },
    },
  ],
};
