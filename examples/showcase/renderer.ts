import type { ConfigureHost, PluginContext } from "@hashieh-ext/api";

import { areas } from "./areas";
import { registerTools } from "./ai-tools";
import { reset } from "./area-commands";
import { COMMAND, SIDEBAR, VIEW } from "./common";
import { registerAll } from "./configure";
import { mountPanel } from "./panel";
import { cleanUp, runDemo } from "./runner";

export { migrateSettings } from "./area-storage";

export function configure(host: ConfigureHost) {
  registerAll(host);
}

export function activate(ctx: PluginContext) {
  ctx.ui.views.register(VIEW, mountPanel(ctx));
  ctx.commands.register(COMMAND, () => ctx.ui.views.open(VIEW));
  ctx.ui.slots.register<"app.sidebar">(SIDEBAR, (el) => {
    const button = ctx.ui.controls.button("SDK showcase", {
      onClick: () => ctx.ui.views.open(VIEW),
    });
    el.append(button);
    return { dispose: () => button.remove() };
  });
  ctx.subscriptions.push(...registerTools(ctx));
  ctx.onDispose(reset, "editor hooks");
  // What other plugins (and the tests) get from this one.
  return {
    demos: () =>
      areas.flatMap((area) =>
        area.demos.map(({ id, title }) => ({ id, title, area: area.id })),
      ),
    run: (id: string, out = document.createElement("div")) =>
      runDemo(ctx, id, out),
    cleanUp: () => cleanUp(ctx),
  };
}
