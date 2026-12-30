import type {
  PluginContext,
  RecordSubmissions,
  SubmissionAudit,
  SubmissionDraft,
  SubmissionEndpoint,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function persistentSubmissionsFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const api: RecordSubmissions = ctx.records.submissions;
  const type = "sample";
  const opts = { signal: new AbortController().signal };
  let saved: SubmissionEndpoint | undefined;
  const settings = (): SubmissionDraft & { persistent: true } => ({
    type,
    persistent: true,
    audience: "signed-in",
    fields: ["title", "amount"],
    fixed: { reviewed: false, color: "green" },
    expiresAt: Date.now() + 900000,
    limit: 8,
  });
  const result = (item: SubmissionEndpoint | "cancelled") => {
    if (item === "cancelled") return item;
    const stable = !saved || saved.endpoint === item.endpoint;
    const revised = !saved || saved.version !== item.version;
    saved = item;
    const exposed = Object.keys(item).some(
      (k) =>
        ![
          "type",
          "endpoint",
          "version",
          "fields",
          "audience",
          "expiresAt",
          "limit",
          "accepted",
          "active",
          "persistent",
          "suspended",
        ].includes(k),
    );
    return {
      active: item.active,
      persistent: item.persistent,
      suspended: item.suspended,
      stable,
      revised,
      exposed,
    };
  };
  return {
    async managePersistentSubmission(action: "enable" | "renew" | "rotate" | "suspend" | "revoke") {
      if (
        !ctx.env.supports("persistent-submissions") ||
        !ctx.permissions.has("records.submissions")
      )
        throw new Error("Missing submission features");
      const ws = workspace();
      if (action === "enable") {
        saved = undefined;
        return result(await api.enable(ws, settings(), opts));
      }
      if (!saved) throw new Error("Missing submission endpoint");
      if (action === "renew") return result(await api.renew(ws, saved, settings(), opts));
      if (action === "rotate") return result(await api.rotate(ws, saved, opts));
      if (action === "suspend") return result(await api.suspend(ws, saved, opts));
      return api.revoke(ws, saved, opts);
    },
    async auditPersistentSubmission() {
      const items: SubmissionAudit[] = await api.audit(workspace(), type, opts);
      return items
        .filter((item) => item.endpoint === saved?.endpoint)
        .map((item) => ({
          action: item.action,
          accepted: item.accepted,
          byYou: item.byYou,
          timed: item.at > 0,
        }));
    },
  };
}
