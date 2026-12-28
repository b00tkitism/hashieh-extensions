import { AIError, PluginError } from "@hashieh-ext/api";
import type { PluginContext } from "@hashieh-ext/api";

import {
  COMMAND,
  PLAYGROUND,
  SIDEBAR,
  VIEW,
  ensurePlayground,
  show,
  type Area,
} from "./common";

const about = (ctx: PluginContext) =>
  `This is ${ctx.plugin.id} ${ctx.plugin.version}. It started because of: ${ctx.plugin.activationReason}` +
  (ctx.plugin.previousVersion ? ` from ${ctx.plugin.previousVersion}.` : ".");

let extras: boolean | undefined;

/** A command, a tab beside notes and a sidebar tab, added on request. */
function addExtras(ctx: PluginContext) {
  const view = (el: HTMLElement) => {
    el.textContent = "A page of the showcase, beside your note.";
    return { dispose: () => el.replaceChildren() };
  };
  ctx.subscriptions.push(
    // The palette starts it without a file.
    ctx.commands.register("showcase.hello", async (file?: Blob) =>
      file ? `Hello back, I got "${await file.text()}"` : "Hello back",
    ),
    ctx.ui.views.register("showcase.note", view),
    ctx.ui.slots.register<"doc.sidebar">("showcase.doc", view),
  );
  return true;
}

export const start: Area = {
  id: "start",
  title: "The basics",
  demos: [
    {
      id: "start.about",
      title: "Know itself and the app",
      sentence:
        "A plugin can see its own version and which app, device and add-on version it runs on.",
      covers: [
        "PluginContext.plugin",
        "PluginContext.env",
        "PluginContext.env.platform",
        "PluginContext.env.affineVersion",
        "PluginContext.env.sdkVersion",
        "PluginContext.env.supports",
        "PluginContext.env.shared",
        "PluginContext.env.modules",
        "PluginModule.activate",
      ],
      run({ ctx, say }) {
        say(about(ctx));
        say(
          `On ${ctx.env.platform}, AFFiNE ${ctx.env.affineVersion}, plugin kit ${ctx.env.sdkVersion}.`,
        );
        say(
          `It can ask what the app can do, for example published pages: ${ctx.env.supports("published-pages") ? "yes" : "no"}.`,
        );
        say(`Shown as a published page now: ${ctx.env.shared ? "yes" : "no"}.`);
        return `The app lends the plugin ${Object.keys(ctx.env.modules ?? {}).length} of its own building blocks.`;
      },
    },
    {
      id: "start.log",
      title: "Write to the developer log, and clean up after itself",
      sentence:
        "A plugin can note things for developers and is told when it has to stop what it started.",
      covers: [
        "PluginContext.log",
        "PluginContext.signal",
        "PluginContext.subscriptions",
        "PluginContext.onDispose",
        "Disposable.dispose",
      ],
      run({ ctx }) {
        ctx.log.info("The showcase wrote this line.");
        let ran = false;
        const later = ctx.onDispose(() => {
          ran = true;
        }, "showcase demo");
        // Everything in this list is stopped together with the plugin.
        ctx.subscriptions.push(later);
        later.dispose();
        return `Wrote a log line, ran a tidy-up step early (${ran ? "it ran" : "it did not run"}). The plugin is ${ctx.signal.aborted ? "stopping" : "running"}.`;
      },
    },
    {
      id: "start.permissions",
      title: "Ask before doing things",
      sentence:
        "A plugin asks you before it changes notes or keeps data, and notices if you change your mind.",
      covers: [
        "PluginContext.permissions",
        "Permissions.has",
        "Permissions.request",
        "Permissions.onDidChange",
        "capability workspace.write",
        "capability storage",
      ],
      async run({ ctx, say, keep }) {
        keep(
          ctx.permissions.onDidChange((changed) =>
            ctx.log.info("Permissions changed", changed),
          ),
        );
        for (const permission of ["workspace.write", "storage"] as const) {
          const allowed =
            ctx.permissions.has(permission) ||
            (await ctx.permissions.request(permission));
          say(`${permission}: ${allowed ? "allowed" : "not allowed"}`);
        }
      },
    },
    {
      id: "start.open",
      title: "Add itself to the app",
      sentence:
        "A plugin can add a button in the sidebar, a page of its own and an entry in the command list.",
      covers: [
        "PluginContext.ui",
        "PluginContext.commands",
        "PluginUI.slots",
        "PluginUI.views",
        "Slots.register",
        "Views.register",
        "Views.open",
        "Commands.register",
        "Commands.has",
        "Commands.execute",
        "Commands.list",
        "slot app.sidebar",
        "slot doc.sidebar",
        "contributes commands",
        "contributes slots",
        "contributes views",
      ],
      async run({ ctx, say }) {
        // The sidebar button, this page and the command "showcase.open" are
        // registered when the plugin starts (renderer.ts).
        extras ??= addExtras(ctx);
        ctx.ui.views.open(VIEW);
        const answer = await ctx.commands.execute(
          "showcase.hello",
          new Blob(["Hello from a file"]),
        );
        const mine = ctx.commands.list().map((command) => command.title);
        const app = ctx.commands
          .list({ includeApp: true })
          .filter((c) => c.app);
        say(
          `AFFiNE itself has ${app.length} commands that a plugin can start.`,
        );
        return `The command "${COMMAND}" (there: ${ctx.commands.has(COMMAND) ? "yes" : "no"}) and the sidebar button "${SIDEBAR}" open the page "${VIEW}". The command "showcase.hello" answered "${show(answer)}". Commands now: ${mine.join(", ")}.`;
      },
    },
    {
      id: "start.playground",
      title: "Make a note of its own",
      sentence: `The showcase makes a note called "${PLAYGROUND}" and changes only that one.`,
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.docs",
        "DocLifecycle.create",
        "PluginContext.workspaces",
        "Workspaces.current",
      ],
      async run({ ctx }) {
        const id = await ensurePlayground(ctx);
        const name = ctx.workspaces.current?.name ?? "this workspace";
        return `The playground is ready in ${name} (note ${id}).`;
      },
    },
    {
      id: "start.errors",
      title: "Say clearly what went wrong",
      sentence:
        "When something fails, the app tells the plugin why, and when to try again.",
      covers: [
        "PluginError.code",
        "PluginError.retryAfterMs",
        "AIError.code",
        "AIError.name",
        "PluginError.name",
      ],
      run({ say }) {
        const busy = new PluginError("busy", "Try later", {
          retryAfterMs: 1000,
        });
        say(
          `${busy.name}: ${busy.code}, try again in ${busy.retryAfterMs} ms.`,
        );
        const quota = new AIError("quota", "The AI allowance is used up");
        return `${quota.name}: ${quota.code}.`;
      },
    },
  ],
};
