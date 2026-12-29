import type {
  AllDocs,
  AllDocsAction,
  AllDocsBadge,
  AllDocsColumn,
  AllDocsFilter,
  AllDocsProvider,
  AllDocsRegistration,
  AllDocsRow,
  AllDocsTarget,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

type Notes = { a: string; b: string; c: string };

export function allDocsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: AllDocs = ctx.allDocs;
  let registration: AllDocsRegistration | undefined;
  const calls: { target: AllDocsTarget; action: string }[] = [];
  return {
    allDocsSupported: () =>
      ctx.env.supports("all-docs") && ctx.permissions.has("notes.read"),
    async newAllDocsNotes(): Promise<Notes> {
      const ws = workspace();
      const create = (name: string) =>
        ctx.docs.create(ws, {
          title: "Extensions · " + name,
          blocks: [
            { flavour: "affine:paragraph", text: "Native All Docs · " + name },
          ],
        });
      const a = await create("First");
      const b = await create("Second");
      const c = await create("Third");
      return { a, b, c };
    },
    mountAllDocs({ a, b, c }: Notes, fa: boolean) {
      registration?.dispose();
      calls.length = 0;
      const ws = workspace();
      const columns: AllDocsColumn[] = [
        {
          id: "points",
          title: fa ? "امتیاز" : "Points",
          type: "number",
          sortable: true,
        },
        {
          id: "owner",
          title: fa ? "گروه" : "Group",
          type: "text",
          sortable: true,
        },
      ];
      const filters: AllDocsFilter[] = [
        { id: "mine", title: fa ? "صف من" : "My queue" },
        { id: "rest", title: fa ? "بعدی" : "Later" },
      ];
      const badges: AllDocsBadge[] = [
        { id: "review", label: fa ? "بازبینی" : "Review", tone: "warning" },
      ];
      const actions: AllDocsAction[] = [
        { id: "inspect", title: fa ? "دیدن ردیف" : "Inspect row" },
      ];
      const provider: AllDocsProvider = {
        id: "queue",
        title: fa ? "کارها" : "Tasks",
        columns,
        filters,
        badges,
        actions,
        run(target, action, signal) {
          signal.throwIfAborted();
          if (target.workspaceId !== ws.id || action !== "inspect")
            throw new Error("Wrong All Docs action");
          calls.push({ target, action });
        },
      };
      registration = api.register(ws, provider);
      const first: AllDocsRow = {
        docId: a,
        values: { points: 10, owner: "Amber" },
        filterIds: ["mine"],
        badgeIds: ["review"],
      };
      registration.update([first]);
      registration.update([
        { docId: b, values: { points: 2, owner: "Blue" }, filterIds: ["mine"] },
        {
          docId: c,
          values: { points: 5, owner: "Green" },
          filterIds: ["rest"],
        },
      ]);
    },
    updateAllDocs({ a, b, c }: Notes) {
      registration?.update(
        [
          {
            docId: c,
            values: { points: 1, owner: "New" },
            filterIds: ["mine"],
            badgeIds: ["review"],
          },
          {
            docId: a,
            values: { points: 7, owner: "Changed" },
            filterIds: ["mine"],
          },
        ],
        [b],
      );
    },
    allDocsCalls: () => calls.slice(),
    closeAllDocs() {
      registration?.dispose();
      registration = undefined;
    },
  };
}
