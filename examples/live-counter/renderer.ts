import type { PluginContext, ServiceMethods } from "@hashieh-ext/api";

import { openCounter } from "./counter";
import type { LiveCounterEvents, LiveCounterServices } from "./exports";

export function activate(ctx: PluginContext) {
  let clicks = 0;
  // For other plugins, such as the SDK showcase. An older app has no provide().
  if (ctx.env.supports("plugin-services")) {
    ctx.plugins.provide({
      count: () => clicks,
    } satisfies ServiceMethods<LiveCounterServices>);
  }
  const added = (event: LiveCounterEvents["added"]) => {
    if (ctx.env.supports("plugin-services")) {
      ctx.plugins.emit("added", event);
    }
  };
  ctx.commands.register("live-counter.open", async () => {
    const target = ctx.selection.get();
    const doc = await ctx.docs.current();
    if (!doc || !target) {
      ctx.ui.notify("Put the cursor in a block first.");
      return;
    }
    ctx.ui.openPanel(
      "Live counter",
      (body) => {
        const count = document.createElement("output");
        const add = document.createElement("button");
        const people = document.createElement("p");
        const status = document.createElement("p");
        add.textContent = "Add one";
        // Screen readers hear it without losing their place.
        status.setAttribute("role", "status");
        body.append(count, " ", add, people, status);
        const counter = openCounter(doc, target.id, (view) => {
          count.textContent = String(view.count);
          // Names come from other people, so they are only ever text.
          people.textContent = view.people
            ? `Also here: ${view.people}`
            : "Nobody else is here";
          status.textContent = view.status;
          add.disabled = !view.canWrite;
        });
        add.onclick = () => {
          try {
            counter.add();
            added({ doc: doc.id, block: target.id, count: ++clicks });
          } catch (error) {
            ctx.ui.notify(String(error), { kind: "error" });
          }
        };
        return counter;
      },
      { presentation: "auto" },
    );
  });
}
