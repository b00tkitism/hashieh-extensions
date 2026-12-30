import type { PluginContext, ViewProps } from "@hashieh-ext/api";

// Two independent packages in the test kit. No catalog or deployed plugin.
export const routedConsumer = {
  activate(ctx: PluginContext) {
    const id = "org.example.consumer.page";
    const provider = "org.example.provider";
    const method = ctx.plugins.describe(provider, "greet");
    if (!method) throw new Error("Missing greeting service");
    const route = { path: ["group", "one"] };
    let current: ViewProps | undefined;
    ctx.ui.views.register(id, (el, initial) => {
      const draw = (props: ViewProps) => {
        current = props;
        el.textContent = props.route.path.join("/") || "root";
      };
      draw(initial);
      return {
        update: draw,
        dispose() { current = undefined; },
      };
    });
    function mounted() {
      if (!current) throw new Error("No active view");
      return current;
    }
    return {
      version: method.version,
      link: () => ctx.ui.views.link(id, route),
      async save() {
        const { view, route: previous } = mounted();
        const hold = view.unsavedWork("Synthetic draft");
        let message;
        try {
          message = await ctx.plugins.invoke(provider, "greet", ["reader"], {
            contract: "^1", signal: previous.signal,
          });
          previous.signal.throwIfAborted();
        } finally {
          hold.dispose();
        }
        view.setRoute(route, { history: "push" });
        return message;
      },
      remove: () => mounted().route.unavailable(),
    };
  },
};
