import type {
  Disposable,
  PluginContext,
  SidebarActionTarget,
  SidebarTree,
  SidebarTreeHandle,
  SidebarTreeItem,
  SidebarTrees,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function sidebarTreeFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const events: SidebarActionTarget[] = [];
  const commands: Disposable[] = [];
  let tree: SidebarTreeHandle | undefined;
  const open = ctx.plugin.id + ".sidebar-open";
  const extra = ctx.plugin.id + ".sidebar-extra";
  const roots = (count: number): SidebarTreeItem[] => [
    {
      id: "today",
      label: "Today · امروز",
      icon: "M3 4h18v16H3zM3 9h18",
      expanded: false,
      children: [
        {
          id: "review",
          label: "بازبینی",
          badge: "باز",
          count,
          draggable: true,
          command: open,
          actions: [extra],
        },
      ],
    },
    {
      id: "done",
      label: "Done",
      icon: "M4 13l5 5 11-12",
      command: open,
      drop: open,
      dropNote: open,
    },
  ];
  const spec = (count: number): SidebarTree => ({
    id: "project",
    label: "Project · پروژه",
    items: roots(count),
  });
  const mount = (count: number) => {
    tree?.dispose();
    const ui: SidebarTrees = ctx.ui;
    tree = ui.registerSidebarTree(workspace(), spec(count));
  };
  const dispose = () => {
    tree?.dispose();
    tree = undefined;
    while (commands.length) commands.pop()?.dispose();
  };
  ctx.subscriptions.push({ dispose });
  return {
    sidebarTreeSupported: () =>
      ctx.env.supports("sidebar-tree") && ctx.permissions.has("notes.read"),
    newSidebarNote: () =>
      ctx.docs.create(workspace(), {
        title: "برگهٔ مقصد · Sidebar note",
        blocks: [
          { flavour: "affine:paragraph", text: "A note for the sidebar" },
        ],
      }),
    showSidebarTree() {
      dispose();
      events.length = 0;
      const run = (target?: SidebarActionTarget) => {
        if (!target) return;
        if (
          target.workspaceId !== workspace().id ||
          target.treeId !== "project" ||
          !["review", "done"].includes(target.itemId) ||
          (target.kind === "drop" && target.sourceId !== "review") ||
          (target.kind === "note" && !target.docId)
        )
          throw new Error("Wrong sidebar target");
        events.push(target);
      };
      commands.push(
        ctx.commands.add<[SidebarActionTarget?]>({
          id: open,
          title: "Inspect sidebar item",
          run,
        }),
      );
      commands.push(
        ctx.commands.add<[SidebarActionTarget?]>({
          id: extra,
          title: "Mark item · نشان",
          run,
        }),
      );
      mount(3);
    },
    updateSidebarTree(count: number) {
      if (!tree) throw new Error("No sidebar tree");
      tree.update(roots(count));
    },
    remountSidebarTree: mount,
    sidebarTreeEvents: () => events.slice(),
    stopSidebarTree: dispose,
  };
}
