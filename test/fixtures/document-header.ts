import type {
  DocumentHeader,
  DocumentHeaderContent,
  DocumentHeaderProvider,
  DocumentHeaderRegistration,
  DocumentHeaderTarget,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Notes = {
  id: string;
  parent: string;
  title: string;
  parentTitle: string;
  renamed: string;
};

export function documentHeaderFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const header: DocumentHeader = ctx.documentHeader;
  let registration: DocumentHeaderRegistration | undefined;
  let current: DocumentHeaderTarget | undefined;
  let pressed = false;
  let fresh = false;
  const invoked: string[] = [];
  return {
    documentHeaderSupported: () =>
      ctx.env.supports("document-header") && ctx.permissions.has("notes.read"),
    async newHeaderNotes(fa: boolean): Promise<Notes> {
      const ws = workspace();
      const parentTitle = fa ? "دفتر پروژه" : "Project notebook";
      const title = fa ? "پیش‌نویس" : "Draft";
      const renamed = fa ? "بازبینی نهایی" : "Final review";
      const parent = await ctx.docs.create(ws, { title: parentTitle });
      const id = await ctx.docs.create(ws, {
        title,
        blocks: [
          { flavour: "affine:paragraph", text: "A note with a live header" },
        ],
      });
      return { id, parent, title, parentTitle, renamed };
    },
    mountDocumentHeader({ id, parent, title, renamed }: Notes, fa: boolean) {
      registration?.dispose();
      current = undefined;
      pressed = false;
      fresh = false;
      invoked.length = 0;
      const ws = workspace();
      const provider: DocumentHeaderProvider = {
        id: "status",
        provide(target, signal): DocumentHeaderContent | null {
          signal.throwIfAborted();
          if (target.docId !== id || target.workspaceId !== ws.id) return null;
          current = target;
          const ready = fa ? "آماده" : "Ready";
          const pinned = fa ? "سنجاق شد" : "Pinned";
          const refreshed = fa ? "به‌روز" : "Updated";
          return {
            breadcrumbs: [parent],
            indicator: {
              label: fresh ? refreshed : pressed ? pinned : ready,
              tone: pressed ? "positive" : "neutral",
            },
            controls: [
              { id: "pin", label: fa ? "سنجاق" : "Pin", pressed },
              {
                id: "rename",
                label: fa ? "تغییر نام" : "Rename",
                write: true,
                disabled: ctx.docs.title(ws, id) === renamed,
              },
              {
                id: "blocked",
                label: fa ? "بسته" : "Unavailable",
                disabled: true,
              },
              { id: "all", label: fa ? "همه اسناد" : "All Docs" },
            ],
          };
        },
        async run(target, action, signal) {
          signal.throwIfAborted();
          if (target.docId !== id || target.workspaceId !== ws.id)
            throw new Error("Wrong header target");
          if (action === "pin") pressed = !pressed;
          else if (action === "rename" && !target.readOnly)
            await ctx.docs.updateMeta(ws, id, { title: renamed }, { title });
          else if (action === "all")
            await ctx.workbench.open(ws, { kind: "all" }, { signal });
          else throw new Error("Unexpected header action");
          invoked.push(action);
        },
      };
      registration = header.register(provider);
    },
    readDocumentHeader() {
      return {
        current,
        invoked,
        title: current && ctx.docs.title(workspace(), current.docId),
      };
    },
    refreshDocumentHeader() {
      fresh = true;
      registration?.refresh();
    },
    closeDocumentHeader() {
      registration?.dispose();
      registration = undefined;
    },
  };
}
