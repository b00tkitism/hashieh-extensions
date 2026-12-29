import type {
  PluginContext,
  RecordSubmissions,
  SubmissionDraft,
  SubmissionEndpoint,
  SubmissionOptions,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordSubmissionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const type = "sample";
  const api: RecordSubmissions = ctx.records.submissions;
  const options = (): SubmissionOptions => ({
    signal: new AbortController().signal,
  });
  let saved: SubmissionEndpoint | undefined;
  const expose = ({
    type,
    endpoint,
    version,
    fields,
    audience,
    expiresAt,
    limit,
    accepted,
    active,
  }: SubmissionEndpoint) => ({
    type,
    endpoint,
    version,
    fields,
    audience,
    expiresAt,
    limit,
    accepted,
    active,
  });
  return {
    submissionSupport() {
      return {
        enabled:
          ctx.env.supports("record-submissions") &&
          ctx.permissions.has("records.submissions"),
        cloud: workspace().kind === "cloud",
      };
    },
    async listSubmissions() {
      const opts = options();
      return (await api.list(workspace(), type, { signal: opts.signal })).map(
        expose,
      );
    },
    async enableSubmissions(mode: SubmissionDraft["audience"]) {
      const draft: SubmissionDraft = {
        type,
        fields: ["title", "amount"],
        fixed: { color: "green", reviewed: false },
        audience: mode,
        ...(mode === "invited"
          ? { inviteEmail: "visitor@example.invalid" }
          : {}),
        expiresAt: Date.now() + 10 * 60_000,
        limit: 4,
      };
      const {
        type: owner,
        fields,
        fixed,
        audience,
        inviteEmail,
        expiresAt,
        limit,
      } = draft;
      const reply = await api.enable(
        workspace(),
        { type: owner, fields, fixed, audience, inviteEmail, expiresAt, limit },
        options(),
      );
      if (reply === "cancelled") return reply;
      saved = reply;
      return expose(saved);
    },
    async revokeSubmissions() {
      if (!saved) throw new Error("Missing synthetic endpoint");
      return api.revoke(workspace(), saved, options());
    },
    async submittedRecordValues(title: string) {
      const page = await ctx.records.query(
        workspace(),
        type,
        { filters: [{ field: "title", op: "eq", value: title }] },
        options(),
      );
      return page.items.map((row) => row.values);
    },
  };
}
