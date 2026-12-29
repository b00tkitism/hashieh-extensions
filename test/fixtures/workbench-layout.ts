import type {
  PluginContext,
  WorkbenchLayout,
  WorkbenchLayoutChange,
  WorkbenchLayouts,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function workbenchLayoutFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const layouts: WorkbenchLayouts = ctx.workbench;
  return {
    layoutSupported: () =>
      ctx.env.supports("workbench-layout") &&
      ctx.permissions.has("workbench.read") &&
      ctx.permissions.has("notes.read") &&
      ctx.permissions.has("workbench.manage"),
    layoutState(): Promise<WorkbenchLayout> {
      return layouts.layout(workspace(), {
        signal: new AbortController().signal,
      });
    },
    arrangeLayout(change: WorkbenchLayoutChange) {
      return layouts.changeLayout(workspace(), change, {
        signal: new AbortController().signal,
      });
    },
    newLayoutDoc: () =>
      ctx.docs.create(workspace(), {
        title: "برگه‌ها · Layout",
        blocks: [
          { flavour: "affine:paragraph", text: "Workspace layout sample" },
        ],
      }),
  };
}
