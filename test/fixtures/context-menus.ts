import type {
  ContextMenuAction, ContextMenus, ContextMenuTarget, Disposable,
  PluginContext, WorkspaceInfo
} from "@hashieh-ext/api";

export function contextMenusFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const ui: ContextMenus = ctx.ui;
  const registrations: Disposable[] = [];
  const calls: ContextMenuTarget[] = [];
  const close = () => {
    while (registrations.length) registrations.pop()?.dispose();
  };
  return {
    menusSupported: () => ctx.env.supports("context-menus")
      && ctx.permissions.has("workbench.read") && ctx.permissions.has("notes.read"),
    async mountNavigationMenus(fa:boolean) {
      close();
      calls.length=0;
      const ws = workspace();
      const label = fa ? "بازبینی" : "Inspect";
      const add = (menu:ContextMenuAction["menu"]) => {
        const action:ContextMenuAction = {
          id:"inspect", menu, title:label,
          run(target,signal) {
            signal.throwIfAborted();
            if (target.menu!==menu || target.workspaceId!==ws.id) throw new Error("Wrong menu");
            calls.push(target);
          }
        };
        registrations.push(ui.registerMenuAction(ws,action));
      };
      try {
        const name = "منو · " + Date.now().toString(36);
        const first = (await ctx.folders.tree(ws))[0];
        const folder = await ctx.folders.create(ws, {name,...(first && {before:first.id})});
        const tag = await ctx.tags.create(ws,{name});
        const collection = await ctx.collections.create(ws,{name});
        add("sidebar"); add("folder"); add("tag"); add("collection");
        const desktop = ctx.env.platform==="desktop";
        if (desktop) add("tab");
        else {
          try {
            add("tab");
            throw new Error("Unexpected native tab menu");
          } catch(error) {
            if (!(error instanceof Error && "code" in error && error.code==="unavailable")) throw error;
          }
        }
        return {label,folder,tag,collection,desktop};
      } catch(error) {
        close();
        throw error;
      }
    },
    navigationMenuCalls:()=>calls.slice(),
    closeNavigationMenus:close,
  };
}
