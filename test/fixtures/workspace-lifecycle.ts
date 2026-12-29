import type {
  PluginContext,
  WorkspaceChoice,
  WorkspaceInfo,
  WorkspaceLifecycle,
  WorkspaceOpenResult,
  WorkspaceRequestOptions,
} from "@hashieh-ext/api";

export function workspaceLifecycleFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const actions: WorkspaceLifecycle = ctx.workspaces;
  let cancel: AbortController | undefined;
  let result: unknown;
  const events: string[] = [];
  const choice = (item: WorkspaceChoice | null) =>
    item && { id: item.id, name: item.name, kind: item.kind };
  async function run(
    command: "choose" | "create" | "open",
    id: string | undefined,
    options: WorkspaceRequestOptions,
  ) {
    if (command === "choose") return choice(await actions.choose(options));
    if (command === "create")
      return choice(await actions.requestCreate(options));
    const reply: WorkspaceOpenResult = await actions.requestOpen(
      id ?? workspace().id,
      options,
    );
    return reply.status;
  }
  ctx.subscriptions.push(
    ctx.workspaces.onDidOpen(({ id }) => events.push("open:" + id)),
    ctx.workspaces.onDidClose(({ id }) => events.push("close:" + id)),
    { dispose: () => cancel?.abort() },
  );
  return {
    workspaceLifecycleSupported: () =>
      ctx.env.supports("workspace-lifecycle") &&
      ctx.permissions.has("workspaces.open") &&
      ctx.permissions.has("workspaces.create"),
    beginWorkspaceAction(command: "choose" | "create" | "open", id?: string) {
      cancel?.abort();
      cancel = new AbortController();
      const options: WorkspaceRequestOptions = { signal: cancel.signal };
      result = undefined;
      void run(command, id, options).then(
        (value) => {
          if (!options.signal?.aborted) result = { value };
        },
        (error) => {
          if (options.signal === cancel?.signal)
            result = {
              code: error.name === "AbortError" ? error.name : error.code,
              message: error.message,
            };
        },
      );
    },
    cancelWorkspaceAction: () => cancel?.abort(),
    workspaceActionState(id?: string) {
      const current = ctx.workspaces.current;
      const known = id && ctx.workspaces.list().find((row) => row.id === id);
      return {
        events: [...events],
        result,
        current: current && choice(current),
        known: known && { ...choice(known), open: known.open },
      };
    },
  };
}
