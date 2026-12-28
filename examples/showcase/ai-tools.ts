import { defineAITool, type PluginContext } from "@hashieh-ext/api";

// Actions that AFFiNE chat can use. The manifest declares all of them.
export const countTool = defineAITool({
  id: "showcase.count-blocks",
  description: "Count the blocks of the open note",
  kind: "read",
  dependsOn: "document",
  scope: "document",
  editor: "page",
  network: true,
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: { facts: { type: "string", maxLength: 2000 } },
    required: ["facts"],
    additionalProperties: false,
  },
  async run(_input, tool) {
    const open = await tool.docs.current();
    const doc = open ?? (await tool.docs.get(tool.workspace, tool.docId));
    const first = doc.blocks()[0];
    let seen = `${doc.blocks().length} blocks`;
    if (first) {
      seen += `, ${doc.records(first.id).keys().length} kept values`;
    }
    const read = await tool.docs.readBlocks(tool.workspace, tool.docId);
    for await (const item of tool.docs.scan(tool.workspace, {
      ids: [tool.docId],
    })) {
      seen += `, scan ${item.status}`;
    }
    const local = await tool.storage.local.open("showcase");
    seen += `, ${read?.length ?? 0} read, ${(await local.keys()).length} saved`;
    if (await tool.secrets.get("showcase-key")) {
      seen += ", a key is stored";
    }
    try {
      const reply = await tool.net.fetch("https://example.com/", {
        signal: tool.signal,
      });
      seen += `, the web answered ${reply.status}`;
    } catch {
      seen += ", the web was not reachable";
    }
    // A search that is not ready must not stop the rest.
    const found = await tool.search
      .query(tool.workspace, "showcase", { signal: tool.signal })
      .catch(() => undefined);
    const { device, user, workspace, blobs } = tool.storage;
    seen += `, ${found?.items.length ?? 0} search hit(s) in ${tool.workspaceId}`;
    seen += `, greeting ${String(tool.settings.get("greeting"))}`;
    seen += `, notes kept: ${Object.keys(device.entries()).length}/${String(user.get("demo"))}/${String(workspace.get("demo"))}`;
    seen += `, ${(await blobs.get("none")) ? "a file" : "no file"}`;
    return { facts: seen };
  },
});

/** Chat can use this one without an open note too. */
export const notesTool = defineAITool({
  id: "showcase.count-notes",
  description: "Count the notes of the whole workspace",
  kind: "read",
  scope: "workspace",
  inputSchema: {
    type: "object",
    properties: {},
    required: [],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: { notes: { type: "integer" } },
    required: ["notes"],
    additionalProperties: false,
  },
  run(_input, tool) {
    const notes = tool.docs.list(tool.workspace);
    const first = tool.docId ?? notes[0];
    return {
      notes: notes.length,
      display: {
        title: "Your notes",
        markdown: `You have **${notes.length}** notes here.`,
        links: first ? [{ docId: first, label: "Open one of them" }] : [],
      },
    };
  },
});

export const renameTool = defineAITool({
  id: "showcase.propose-line",
  description: "Propose a new first line for the open note",
  kind: "propose-edit",
  scope: "document",
  editor: "page",
  inputSchema: {
    type: "object",
    properties: { text: { type: "string", maxLength: 200 } },
    required: ["text"],
    additionalProperties: false,
  },
  onSettled(status) {
    console.info(`The proposed line was ${status}.`);
  },
  async run(input, tool) {
    const doc = await tool.docs.get(tool.workspace, tool.docId);
    const line = doc
      .blocks()
      .find((b) => b.flavour === "affine:paragraph" && b.text);
    return {
      summary: "Replace the first line",
      operations: line
        ? [
            {
              type: "text.replace",
              blockId: line.id,
              start: 0,
              expected: line.text,
              replacement: input.text,
            },
          ]
        : [],
    };
  },
});

/** What chat has asked the showcase to remember. */
export const reminders: string[] = [];

export const remindTool = defineAITool({
  id: "showcase.remember",
  description: "Suggest a sentence for the showcase to remember",
  kind: "propose-action",
  scope: "document",
  dependsOn: "selection",
  inputSchema: {
    type: "object",
    properties: { text: { type: "string", maxLength: 200 } },
    required: ["text"],
    additionalProperties: false,
  },
  run: ({ text }) => ({
    summary: "Remember this until the app closes",
    details: [{ label: "Sentence", value: text }],
  }),
  confirm({ text }) {
    reminders.push(text);
  },
  onSettled(status, { text }) {
    console.info(`Remember "${text}": ${status}.`);
  },
});

/**
 * activate() calls this. Chat knows the actions from the manifest before the
 * plugin starts, and drops those that the start does not register.
 */
export const registerTools = (ctx: PluginContext) => [
  ctx.ai.registerTool(countTool),
  ctx.ai.registerTool(notesTool),
  ctx.ai.registerTool(renameTool),
  ctx.ai.registerTool(remindTool),
];
