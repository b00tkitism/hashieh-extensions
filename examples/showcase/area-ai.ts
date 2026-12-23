import type { PluginContext } from "@affine-ext/api";

import { countTool, renameTool } from "./ai-tools";
import { cannot, type Area } from "./common";

async function provider(ctx: PluginContext) {
  const state = await ctx.ai.availability();
  if (!state.available) {
    cannot(
      `No AI provider is connected (${state.reason}). The demo asks the app first, then stops.`,
    );
  }
  return state;
}

const question = {
  prompt: "Answer with one short friendly sentence.",
  context: [{ label: "note", text: "The showcase says hello." }],
};

let registered = false;

export const ai: Area = {
  id: "ai",
  title: "AI",
  demos: [
    {
      id: "ai.availability",
      title: "Check whether AI can be used",
      sentence:
        "A plugin can ask whether an AI provider is connected and how much of your allowance is used.",
      needs: ["ai.generate"],
      covers: [
        "PluginContext.ai",
        "AI.availability",
        "AI.onDidChangeAvailability",
        "AI.quota",
        "capability ai.generate",
      ],
      async run({ ctx, keep }) {
        keep(ctx.ai.onDidChangeAvailability(() => ctx.log.info("AI changed")));
        const state = await ctx.ai.availability();
        if (!state.available) {
          return `AI cannot be used right now: ${state.reason}.`;
        }
        const quota = await ctx.ai.quota();
        return `AI is ready. Used ${quota?.used ?? "?"} of ${quota?.limit ?? "no limit"}.`;
      },
    },
    {
      id: "ai.write",
      title: "Ask the AI to write",
      sentence:
        "A plugin can ask the AI for an answer, all at once, word by word or as a chat.",
      needs: ["ai.generate"],
      covers: ["AI.generate", "AI.stream", "AI.chat"],
      async run({ ctx, say, signal }) {
        await provider(ctx);
        say(await ctx.ai.generate({ ...question, signal }));
        let streamed = "";
        for await (const piece of ctx.ai.stream({ ...question, signal })) {
          streamed += piece;
        }
        say(streamed);
        let chat = "";
        for await (const event of ctx.ai.chat({
          messages: [{ role: "user", content: question.prompt }],
          signal,
        })) {
          if (event.type === "text") {
            chat += event.text;
          }
        }
        return chat;
      },
    },
    {
      id: "ai.tools",
      title: "Give AFFiNE chat new actions",
      sentence:
        "A plugin can offer actions to AFFiNE chat: one that reads and one that proposes a change you approve.",
      needs: ["ai.tools", "storage", "net"],
      covers: [
        "AI.registerTool",
        "function defineAITool",
        "contributes aiTools",
        "capability ai.tools",
        "AIToolBase.id",
        "AIToolBase.description",
        "AIToolBase.editor",
        "AIToolBase.inputSchema",
        "AIToolBase.outputSchema",
        "AIToolBase.network",
        "AIReadTool.kind",
        "AIReadTool.dependsOn",
        "AIReadTool.run",
        "AIEditTool.kind",
        "AIEditTool.run",
        "AIToolContext.net",
        "AIToolContext.net.fetch",
        "AIToolContext.docId",
        "AIToolContext.docs",
        "AIToolContext.search",
        "AIToolContext.secrets",
        "AIToolContext.settings",
        "AIToolContext.signal",
        "AIToolContext.storage",
        "AIToolContext.workspace",
        "AIToolContext.workspaceId",
        "AIToolStorage.blobs",
        "AIToolStorage.device",
        "AIToolStorage.local",
        "AIToolStorage.user",
        "AIToolStorage.workspace",
        "AIToolContext.secrets.get",
        "AIToolDocs.current",
        "AIToolDocs.get",
        "AIToolDocs.scan",
        "AIToolDocs.readBlocks",
        "AIToolDoc.records",
        "AIToolStorage.local.open",
      ],
      run({ ctx }) {
        if (!registered) {
          ctx.subscriptions.push(
            ctx.ai.registerTool(countTool),
            ctx.ai.registerTool(renameTool),
          );
          registered = true;
        }
        return `AFFiNE chat can now use "${countTool.id}" and "${renameTool.id}". With a provider connected, ask chat to count the blocks of your note.`;
      },
    },
  ],
};
