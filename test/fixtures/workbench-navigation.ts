import type {
  PluginContext,
  WorkbenchDestination,
  WorkbenchNavigation,
  WorkbenchNavigationOptions,
  WorkbenchSidebar,
  WorkbenchSidebarState,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function workbenchNavigationFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const workbench: WorkbenchNavigation = ctx.workbench;
  const options = (): WorkbenchNavigationOptions => ({
    signal: new AbortController().signal,
  });
  return {
    workbenchNavigationSupported: () =>
      ctx.env.supports("workbench-navigation") &&
      ctx.permissions.has("workbench.read") &&
      ctx.permissions.has("workbench.navigate") &&
      ctx.permissions.has("notes.read"),
    async newWorkbenchTargets() {
      const ws = workspace();
      const id = await ctx.docs.create(ws, {
        title: "مسیرها · Workbench",
        blocks: [{ flavour: "affine:paragraph", text: "Navigation start" }],
      });
      const tagName = "برچسب مقصد " + id.slice(-8);
      const collectionName = "مجموعه مقصد " + id.slice(-8);
      const tag = await ctx.tags.create(ws, { name: tagName });
      const collection = await ctx.collections.create(ws, {
        name: collectionName,
      });
      return { id, tag, collection, tagName, collectionName };
    },
    workbenchRoute(destination: WorkbenchDestination) {
      return workbench.open(workspace(), destination, options());
    },
    async workbenchLayout() {
      const state: WorkbenchSidebarState = await workbench.sidebars(
        workspace(),
        options(),
      );
      return { navigation: state.navigation, tools: state.tools };
    },
    workbenchSidebar(which: WorkbenchSidebar, visible: boolean) {
      return workbench.setSidebar(workspace(), which, visible, options());
    },
  };
}
