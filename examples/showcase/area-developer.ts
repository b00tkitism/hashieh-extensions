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
        "PluginServices.activate",
        "PluginServices.call",
        "PluginServices.invoke",
        "PluginServices.on",
        "PluginError.provider",
        "PluginModule.activate",
        "PluginModule.configure",
      ],
      async run({ ctx, say, keep }) {
        // A plugin may only ask for those that its manifest names.
        const other: string = "org.example.live-counter";
        keep(ctx.plugins.onDidChange(other, (p) => ctx.log.info(p.status)));
        // Works before the other plugin runs, and after it starts again.
        keep(
          ctx.plugins.on<{ count: number }>(other, "added", ({ count }) =>
            say(`Live counter told us that it is at ${count} now.`),
          ),
        );
        try {
          ctx.plugins.exports(other);
        } catch (error) {
          say(
            `Its live object is only for plugins that require it: ${String(error)}`,
          );
        }
        const { status, reason } = ctx.plugins.status(other);
        say(`"Live counter" is ${status}${reason ? ` (${reason})` : ""}.`);
        if (status !== "available" && reason !== "not-started") {
          return cannot(
            "Install and turn on the Live counter example to see one plugin call another.",
          );
        }
        await ctx.plugins.activate(other);
        try {
          await ctx.plugins.call(other, "nothing");
        } catch (error) {
          if (error instanceof PluginError && error.provider === other) {
            say(`Asking for something it does not have: "${error.code}".`);
          }
        }
        const count = await ctx.plugins.invoke<number>(other, "count", [], {
          timeoutMs: 5000,
        });
        return `Live counter was clicked ${count} times since it started.`;
      },
    },
    {
      id: "developer.offer",
      title: "Offer something to other plugins",
      sentence:
        "A plugin can answer other plugins, sees which one asks, and can tell them when something happens.",
      covers: ["PluginServices.provide", "PluginServices.emit"],
      run({ ctx, say, keep }) {
        keep(
          ctx.plugins.provide({
            greet: ([name], { id, signal }) => {
              signal.addEventListener("abort", () =>
                ctx.log.info(`${id} stopped`),
              );
              return `Hello ${show(name)}, sent by ${id}`;
            },
          }),
        );
        say("Plugins that name the showcase in their manifest can call greet.");
        ctx.plugins.emit("greeting", { text: "Hello from the showcase" });
        return "Every plugin that listens has received a greeting.";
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
