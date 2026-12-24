import { aiLimits, type PluginContext } from "@affine-ext/api";

import { countTool, notesTool, remindTool, renameTool } from "./ai-tools";
import { cannot, playground, type Area } from "./common";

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
        // What one request can carry: the server's answer, or the SDK's limit.
        const room = state.maxInputChars ?? aiLimits.request.inputChars;
        return `AI is ready. One request takes ${room} characters. Used ${quota?.used ?? "?"} of ${quota?.limit ?? "no limit"}.`;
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
        "A plugin can offer actions to AFFiNE chat: one that reads, one that proposes a change of your note and one that does something itself. You approve the last two.",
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
        "AIToolBase.network",
        "AIReadTool.kind",
        "AIReadTool.scope",
        "AIWorkspaceReadTool.kind",
        "AIWorkspaceReadTool.scope",
        "AIWorkspaceReadTool.outputSchema",
        "AIWorkspaceReadTool.run",
        "AIWorkspaceToolContext.docId",
        "AIReadTool.dependsOn",
        "AIReadTool.run",
        "AIReadTool.outputSchema",
        "AIEditTool.kind",
        "AIEditTool.scope",
        "AIEditTool.run",
        "AIEditTool.outputSchema",
        "AIEditTool.onSettled",
        "AIActionTool.kind",
        "AIActionTool.scope",
        "AIActionTool.dependsOn",
        "AIActionTool.outputSchema",
        "AIActionTool.run",
        "AIActionTool.confirm",
        "AIActionTool.onSettled",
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
            ctx.ai.registerTool(notesTool),
            ctx.ai.registerTool(renameTool),
            ctx.ai.registerTool(remindTool),
          );
          registered = true;
        }
        return `AFFiNE chat can now use "${countTool.id}", "${notesTool.id}", "${renameTool.id}" and "${remindTool.id}". With a provider connected, ask chat to count the blocks of your note, or on the page of the chat to count your notes.`;
      },
    },
    {
      id: "ai.open-chat",
      title: "Start a question in AFFiNE chat",
      sentence:
        "A plugin can open the chat with a question ready in the message box. Nothing is sent until you press Send, and what you had typed stays.",
      needs: [],
      covers: ["AI.openChat"],
      async run({ ctx, signal }) {
        if (!ctx.env.supports("ai-chat-surfaces")) {
          cannot("This version of the app cannot open the chat for a plugin.");
        }
        const isOpen = await ctx.ai.openChat(
          {
            prompt: "What plugins do I have?",
            context: [
              { label: "From the showcase", text: "I am trying the SDK." },
            ],
          },
          { signal },
        );
        return isOpen
          ? "The chat is open with a question in its message box. Send it, or delete it."
          : "There is no chat here: AI is turned off, or no note is open on a phone.";
      },
    },
    {
      id: "ai.review",
      title: "Ask before something changes",
      sentence:
        "A plugin can show you exactly what it wants to change, in one note or in many. Nothing happens until you agree, and you can undo it.",
      needs: ["workspace.write", "storage"],
      covers: [
        "AI.review",
        "AIReviewRequest.summary",
        "AIReviewRequest.documents",
        "AIReviewRequest.action",
        "AIReviewRequest.action.details",
        "AIReviewRequest.action.confirm",
        "AIReviewResult.status",
        "AIReviewResult.results",
        "AIReviewResult.action",
        "AIReviewResult.code",
        "AIReviewResult.undo",
      ],
      async run({ ctx, say, signal }) {
        if (!ctx.env.supports("ai-review")) {
          cannot("This version of the app cannot show such a review yet.");
        }
        const { id: docId } = await playground(ctx);
        let told = "";
        const answer = await ctx.ai.review(
          {
            summary: "Add a line to the playground and say hello",
            documents: [
              {
                docId,
                operations: [
                  {
                    type: "block.insert",
                    blocks: [
                      {
                        flavour: "affine:paragraph",
                        text: "You agreed to this line.",
                      },
                    ],
                  },
                ],
              },
            ],
            action: {
              details: [{ label: "Afterwards", value: "Say hello here" }],
              confirm() {
                told = "Hello!";
              },
            },
          },
          { signal },
        );
        const { status, results, action, code, undo } = answer;
        if (status !== "applied") {
          return `Nothing was changed: ${status}${code ? ` (${code})` : ""}.`;
        }
        say(`${results.length} note changed, action ${action}. ${told}`);
        await undo?.();
        return "You agreed, the line was added, and it was taken back again.";
      },
    },
  ],
};
