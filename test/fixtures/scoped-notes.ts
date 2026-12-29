import type {
  ApprovedNote,
  ApprovedNotePage,
  ApprovedNotes,
  CrossWorkspaceNotes,
  CrossWorkspaceRequest,
  NativeExportFormat,
  NoteAccessAction,
  NoteAccessRequest,
  NoteAccessScope,
  ScopedPluginContext,
  ScopedRoleChange,
} from "@hashieh-ext/api";

export function activate(ctx: ScopedPluginContext) {
  let grant: ApprovedNotes | null = null;
  let controller: AbortController | undefined;
  let external: CrossWorkspaceNotes | null = null;
  const source = () => {
    if (!external) throw new Error("Missing cross-workspace approval");
    return external;
  };
  const crossDetails = () =>
    external && {
      workspaceId: external.workspaceId,
      destinationWorkspaceId: external.destinationWorkspaceId,
      expiresAt: external.expiresAt,
      ended: external.signal.aborted,
      copy: external.canRequestCopy,
      api: Object.keys(external).sort(),
    };
  const active = () => {
    if (!grant) throw new Error("Missing note approval");
    return grant;
  };
  const details = () =>
    grant && {
      workspaceId: grant.workspaceId,
      scope: grant.scope,
      expiresAt: grant.expiresAt,
      actions: [...grant.actions],
      ended: grant.signal.aborted,
    };
  async function ask(
    scope: NoteAccessScope,
    actions: NoteAccessAction[] = ["read"],
  ) {
    controller = new AbortController();
    const input: NoteAccessRequest = {
      scope,
      actions,
      signal: controller.signal,
    };
    grant = await ctx.scopedNotes.request(input);
    return details();
  }
  const command = ctx.commands.register(ctx.plugin.id + ".approve", () =>
    ask("selected"),
  );
  const fixture = {
    details,
    ask,
    crossDetails,
    async askFromWorkspace(copy: boolean) {
      controller = new AbortController();
      const request: CrossWorkspaceRequest = {
        copy,
        signal: controller.signal,
      };
      external = await ctx.scopedNotes.requestFromWorkspace(request);
      return crossDetails();
    },
    sourceRead: (id: string) => source().read(id),
    sourceList: () => source().list(),
    sourceEnd: () => source().dispose(),
    requestCopy: (id: string) => source().requestCopy(id),
    info: () => ({
      id: ctx.plugin.id,
      version: ctx.plugin.version,
      platform: ctx.env.platform,
      supported: ctx.env.supports("scoped-notes"),
      allowed: ctx.permissions.has("notes.scoped"),
      cross:
        ctx.env.supports("cross-workspace-notes") &&
        ctx.permissions.has("workspaces.cross"),
      api: Object.keys(ctx).sort(),
    }),
    abort: () => controller?.abort(),
    end: () => grant?.dispose(),
    read: (id: string): Promise<ApprovedNote> => active().read(id),
    list: (limit: number, after?: string): Promise<ApprovedNotePage> =>
      active().list({ limit, after }),
    append: (id: string, version: string, text: string) =>
      active().append(id, { version, text }),
    export: (id: string, format: NativeExportFormat) =>
      active().requestExport(id, { format }),
    publish: (id: string, mode: "page" | "edgeless" | "revoke") =>
      active().requestPublication(id, mode),
    role: (id: string, change: ScopedRoleChange) =>
      active().requestRole(id, change),
  };
  Object.assign(globalThis, { scopedNotesFixture: fixture });
  ctx.signal.addEventListener(
    "abort",
    () => {
      command.dispose();
      grant?.dispose();
      external?.dispose();
      Reflect.deleteProperty(globalThis, "scopedNotesFixture");
    },
    { once: true },
  );
}
