import { AIError, type PluginContext } from "@hashieh-ext/api";

const noArguments = {
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
} as const;

export function activate(ctx: PluginContext) {
  ctx.commands.register("__ID__.explain", () => {
    const text = ctx.selection
      .getAll()
      .map((item) => item.selected)
      .join("\n");
    if (!text) {
      ctx.ui.notify("Select some text first");
      return;
    }
    ctx.ui.openPanel("Explanation", (body, panel) => {
      const status = body.appendChild(document.createElement("p"));
      status.setAttribute("role", "status");
      const answer = body.appendChild(document.createElement("p"));
      const stopped = new AbortController();
      const stop = body.appendChild(
        ctx.ui.controls.button("Stop", { onClick: () => stopped.abort() }),
      );
      const write = async () => {
        if (!(await ctx.ai.availability()).available) {
          status.textContent = "AI is not available here";
          return;
        }
        status.textContent = "Writing";
        const stream = ctx.ai.stream({
          prompt: "Explain this in simple words.",
          // Nothing of the workspace is sent but what you name here.
          context: [{ label: "Selection", text }],
          signal: AbortSignal.any([stopped.signal, panel.signal]),
        });
        for await (const part of stream) answer.textContent += part;
        status.textContent = "Done";
      };
      write()
        .catch((error) => {
          if (!(error instanceof AIError)) throw error;
          status.textContent =
            error.code === "cancelled" ? "Stopped" : error.message;
        })
        .finally(() => (stop.disabled = true));
      return { dispose: () => body.replaceChildren() };
    });
  });

  // AFFiNE chat can call this. It only reads.
  ctx.ai.registerTool({
    id: "__ID__.lines",
    description: "Count the lines of text in the open note.",
    kind: "read",
    inputSchema: noArguments,
    outputSchema: {
      type: "object",
      properties: { lines: { type: "integer" } },
      required: ["lines"],
      additionalProperties: false,
    },
    async run(_input, tool) {
      // Use `tool`, not `ctx`: it can only read, and ends with the call.
      const blocks = await tool.docs.readBlocks(tool.workspace, tool.docId);
      return { lines: blocks?.filter((block) => block.text).length ?? 0 };
    },
  });
}
