import type {
  Disposable,
  MobileAction,
  MobileActions,
  MobileActionTarget,
  MobileSelectionPlace,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function mobileActionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: MobileActions = ctx.mobile;
  const registrations: Disposable[] = [];
  const calls: MobileActionTarget[] = [];
  let created: { id: string; blockId: string } | undefined;
  const close = () => {
    while (registrations.length) registrations.pop()?.dispose();
  };
  return {
    mobileActionsSupported: () =>
      ctx.env.supports("mobile-actions") &&
      ctx.permissions.has("workbench.navigate") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("editor.observe") &&
      ctx.permissions.has("workspace.write"),
    mountMobileActions(fa: boolean) {
      close();
      calls.length = 0;
      created = undefined;
      const ws = workspace();
      const add = (
        id: string,
        title: string,
        surface: MobileAction["surface"],
      ) => {
        const item: MobileAction = {
          id,
          title,
          surface,
          async run(target, signal) {
            signal.throwIfAborted();
            if (target.workspaceId !== ws.id || target.surface !== surface)
              throw new Error("Wrong mobile target");
            if (target.surface === "navigation")
              await ctx.workbench.open(ws, { kind: "all" }, { signal });
            if (target.surface === "quick-create") {
              const text = "Mobile · همراه";
              const id = await ctx.docs.create(ws, {
                title: fa ? "یادداشت همراه" : "Mobile note",
                blocks: [{ flavour: "affine:paragraph", text }],
                signal,
              });
              const blockId = (await ctx.docs.readBlocks(ws, id))?.find(
                (row) => row.text === text,
              )?.id;
              if (!blockId) throw new Error("Missing created paragraph");
              signal.throwIfAborted();
              created = { id, blockId };
              ctx.docs.open(ws, id, { mode: "page" });
            }
            if (target.surface === "selection") {
              const places: readonly MobileSelectionPlace[] = target.places;
              if (!places.length || places[0].id !== created?.blockId)
                throw new Error("Wrong selected block");
            }
            calls.push(target);
          },
        };
        if (surface === "selection") item.write = false;
        registrations.push(api.registerAction(ws, item));
      };
      try {
        add("browse", fa ? "همه اسناد" : "Browse notes", "navigation");
        add("draft", fa ? "یادداشت تازه" : "Create a draft", "quick-create");
        add("check", fa ? "بازبینی اشتراک" : "Review sharing", "share");
        add("capture", fa ? "موقعیت انتخاب" : "Selected position", "selection");
        return "registered";
      } catch (error) {
        close();
        if (error instanceof Error && "code" in error) return error.code;
        throw error;
      }
    },
    setMobileSelection() {
      if (!created) throw new Error("Missing mobile note");
      ctx.selection.set({
        workspace: workspace().id,
        doc: created.id,
        id: created.blockId,
        offset: 0,
        length: 6,
      });
    },
    mobileActionState: () => ({ created, calls: calls.slice() }),
    closeMobileActions: close,
  };
}
