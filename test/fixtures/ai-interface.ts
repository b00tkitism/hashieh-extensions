import type {
  AIArtifact,
  AIArtifactPart,
  AIArtifactProvider,
  AIContextSource,
  AIInterface,
  AIReusableAction,
  Disposable,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function aiInterfaceFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: AIInterface = ctx.ai;
  const calls: string[] = [];
  const registrations: Disposable[] = [];
  const clear = () => {
    for (const item of registrations.splice(0)) item.dispose();
  };
  return {
    aiInterfaceSupported: () =>
      ctx.env.supports("ai-interface") && ctx.permissions.has("ai.interface"),
    startAIInterface() {
      clear();
      const ws = workspace();
      calls.length = 0;
      const source: AIContextSource = {
        id: "release-sample",
        title: "Source · زمینه",
        provide(signal) {
          signal.throwIfAborted();
          calls.push("context");
          return "Release notes · یادداشت";
        },
      };
      const prompt: AIReusableAction = {
        id: "review-prompt",
        title: "Prompt · دستور",
        async prepare(signal) {
          signal.throwIfAborted();
          calls.push("action");
          return "Explain the highlights · نکته‌ها";
        },
      };
      const artifact: AIArtifactProvider = {
        id: "review-outline",
        title: "Artifact · خروجی",
        preview(signal): AIArtifact {
          signal.throwIfAborted();
          calls.push("artifact");
          const parts: AIArtifactPart[] = [
            { kind: "heading", text: "Summary · خلاصه" },
            { kind: "paragraph", text: "A plain paragraph · بند" },
            { kind: "quote", text: "<strong>literal</strong>" },
            { kind: "code", text: "x + 1" },
          ];
          return { title: "Release outline · طرح", parts };
        },
      };
      registrations.push(api.registerContextSource(ws, source));
      registrations.push(api.registerAction(ws, prompt));
      registrations.push(api.registerArtifact(ws, artifact));
      return registrations.length;
    },
    aiInterfaceCalls: () => calls.slice(),
    async aiInterfaceBlocks(docId: string) {
      const blocks = await ctx.docs.readBlocks(workspace(), docId);
      if (!blocks) throw new Error("Chat document is unavailable");
      return blocks.flatMap((block) =>
        typeof block.text === "string"
          ? [{ flavour: block.flavour, text: block.text }]
          : [],
      );
    },
    stopAIInterface: clear,
  };
}
