import type {
  PluginContext,
  RecordJobs,
  RecordSchedule,
  RecordScheduleDraft,
  RecordScheduleRef,
  RecordScheduleResult,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function recordJobsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const jobs: RecordJobs = ctx.records.jobs;
  const type = "sample";
  let id: string;
  let current: RecordSchedule | undefined;
  let old: RecordSchedule | undefined;
  const code = (e: { code: string }) => e.code;
  const key = () => ({ type, id });
  const ref = (s?: RecordSchedule): RecordScheduleRef => {
    if (!s) throw new Error("Missing schedule");
    return { ...key(), revision: s.revision };
  };
  return {
    async startJobChecks() {
      if (
        !ctx.env.supports("record-jobs") ||
        !ctx.env.supports("record-notifications") ||
        !ctx.permissions.has("records.jobs") ||
        !ctx.permissions.has("records.notify")
      )
        throw new Error("Missing job surface");
      const ws = workspace();
      id = ctx.records.allocateId();
      current = old = undefined;
      const list = await jobs
        .list(ws, type, { first: 1 })
        .then((page) => page.items.length, code);
      return { local: ws.kind !== "cloud", id, list };
    },
    async changeJob(action: "schedule" | "pause" | "resume" | "cancel") {
      const ws = workspace();
      let result: RecordScheduleResult;
      if (action === "schedule") {
        const now = Date.now();
        const draft: RecordScheduleDraft = {
          version: 1,
          startAt: now + 3600000,
          expiresAt: now + 7200000,
          timeZone: "Asia/Tehran",
          missed: "skip",
          attempts: 2,
          steps: [
            { kind: "create", values: { title: "زمان‌بندی", code: id } },
            { kind: "notify", from: 0 },
          ],
        };
        result = await jobs.schedule(ws, { ...key(), draft });
      } else {
        const schedule = ref(current);
        result = await (action === "pause"
          ? jobs.pause(ws, schedule)
          : action === "resume"
            ? jobs.resume(ws, schedule)
            : jobs.cancel(ws, schedule));
      }
      if (result === "cancelled") return "declined";
      old = current;
      current = result;
      return result.state;
    },
    async inspectJob() {
      const ws = workspace();
      const page = await jobs.runs(ws, key(), { first: 2 }).catch(code);
      if (typeof page === "string") return page;
      return {
        state: page.schedule.state,
        fresh: page.schedule.revision === current?.revision,
        count: page.items.length,
      };
    },
    async invalidJobControls() {
      const ws = workspace();
      const missing = ctx.records.allocateRetryKey();
      return [
        await jobs.pause(ws, ref(old)).catch(code),
        await jobs.cancelRun(ws, ref(current), missing).catch(code),
        await jobs.retry(ws, ref(current), missing).catch(code),
      ];
    },
  };
}
