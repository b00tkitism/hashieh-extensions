import type {
  AIControls,
  AIControlState,
  AIUsageRecord,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function aiControlsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: AIControls = ctx.ai;
  let result: Promise<string> | undefined;
  return {
    aiControlsSupported: () =>
      ctx.env.supports("ai-controls") && ctx.permissions.has("ai.generate"),
    async readAIControls() {
      const state: AIControlState = await api.controls({
        signal: new AbortController().signal,
      });
      return {
        id: ctx.plugin.id,
        workspaceId: workspace().id,
        dailyLimit: state.dailyLimit,
        requestsToday: state.requestsToday,
        resetsAt: state.resetsAt,
        approvedModels: state.approvedModels,
        usage: state.usage.map((record: AIUsageRecord) => ({
          extensionId: record.extensionId,
          version: record.version,
          at: record.at,
          kind: record.kind,
          status: record.status,
          model: record.model,
        })),
        fields: Object.keys(state).sort(),
      };
    },
    startAIControlReview() {
      result = ctx.ai
        .review({
          summary: "Inspect synthetic activity · فعالیت آزمایشی",
          action: {
            details: [
              { label: "Preview", value: "Example text stays out of history" },
            ],
            confirm() {
              throw new Error("This review is only for rejection");
            },
          },
        })
        .then(
          (answer) => answer.status,
          () => "error",
        );
    },
    aiControlReviewResult: () => result,
  };
}
