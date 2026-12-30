import type {
  PluginContext,
  RecordJobs,
  RecordJobBatch,
  RecordJobCalendar,
  RecordJobCondition,
  RecordJobTrigger,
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
        !ctx.env.supports("record-triggers") ||
        !ctx.env.supports("record-conditions") ||
        !ctx.env.supports("record-recurrence") ||
        !ctx.env.supports("record-batches") ||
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
    async previewJobCalendar() {
      const calendar: RecordJobCalendar = {
        startAt: Date.parse("2024-01-30T12:15:00Z"),
        expiresAt: Date.parse("2025-01-01T00:00Z"),
        timeZone: "UTC",
        repeat: { months: 1, day: -1 },
      };
      return jobs
        .occurrences(workspace(), type, calendar, { first: 2 })
        .catch(code);
    },
    async changeJob(
      action:
        | "schedule"
        | "pause"
        | "resume"
        | "cancel"
        | "event"
        | "batch"
        | "replay",
    ) {
      const ws = workspace();
      let result: RecordScheduleResult;
      const now = Date.now();
      if (action === "replay") {
        result = await jobs.replay(ws, ref(current), null);
      } else if (action === "batch") {
        const input: RecordJobBatch = {
          ...key(),
          startAt: now + 3600000,
          expiresAt: now + 7200000,
          attempts: 2,
          chunkSize: 1,
          changes: ["گروه یک", "گروه دو"].map((title) => {
            const row = ctx.records.allocateId();
            return {
              action: "create",
              type,
              id: row,
              values: { title, code: row },
            };
          }),
        };
        result = await jobs.batch(ws, input);
      } else if (action === "event") {
        const trigger: RecordJobTrigger = {
          actions: ["create"],
          fields: ["amount", "title"],
          record: ctx.records.allocateId(),
          delayMinutes: 5,
        };
        const condition: RecordJobCondition = {
          all: [
            { from: "event", field: "amount", test: "gte", value: 5 },
            {
              not: {
                from: "event",
                field: "title",
                test: "eq",
                value: "مستثنی",
              },
            },
          ],
        };
        result = await jobs.schedule(ws, {
          ...key(),
          draft: {
            version: 1,
            timeZone: "Asia/Tehran",
            startAt: now + 3600000,
            expiresAt: now + 7200000,
            missed: "latest",
            attempts: 2,
            trigger,
            condition,
            steps: [{ kind: "updateEvent", values: { reviewed: true } }],
          },
        });
      } else if (action === "schedule") {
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
    async inspectJobSummary() {
      if (!ctx.env.supports("record-job-summary")) throw new Error("Missing summary");
      const ws = workspace();
      const page = await jobs.runs(ws, key(), { first: 1, summary: true });
      const count = () => ctx.diagnostics.snapshot().timings
        .find(item => item.name === "records.query")?.count ?? 0;
      const before = count();
      await ctx.records.query(ws, type, { first: 1 });
      return { summary: page.summary, timed: count() > before };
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
