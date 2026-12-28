// A panel that answers questions about a note, and two tools for AFFiNE chat.
// It sends only what the user chose, streams the answer with Stop, says what
// each failure means, and changes a note only after the user agreed.
import {
  AIError,
  type PluginContext,
  type Selection,
  type ViewProps,
} from "@hashieh-ext/api";

import { messages } from "./messages";

const PANEL = "org.example.assistant.panel";
const noArguments = {
  type: "object",
  properties: {},
  required: [],
  additionalProperties: false,
} as const;

export function activate(ctx: PluginContext) {
  // What the user selected last, in any note. Typing in a field of the panel
  // ends the selection in the note. That is no new choice, so keep the last
  // one. A caret in the note is one: it selects no text.
  let chosen: Selection[] = [];
  const choose = (selection: Selection[]) => {
    if (selection.length) chosen = selection;
  };
  ctx.selection.onDidChangeAll(choose);
  // The plugin can start with text selected, when its panel is opened.
  choose(ctx.selection.getAll());
  ctx.commands.register("org.example.assistant.open", () => {
    ctx.ui.views.open(PANEL);
  });
  ctx.ui.views.register(PANEL, (el, props) =>
    panel(ctx, el, props, () => chosen),
  );
  tools(ctx);
}

function panel(
  ctx: PluginContext,
  el: HTMLElement,
  props: ViewProps,
  chosen: () => Selection[],
) {
  let docId = props.docId;
  let running: AbortController | undefined;

  const form = el.appendChild(document.createElement("form"));
  const source = ctx.ui.controls.select("What to send", [
    { value: "selection", label: "The selected text" },
    { value: "note", label: "The whole note" },
  ]);
  const question = ctx.ui.controls.textarea("Question", "");
  const ask = ctx.ui.controls.button("Ask", {
    kind: "primary",
    onClick: () => void run(),
  });
  const stop = ctx.ui.controls.button("Stop", {
    onClick: () => running?.abort(),
  });
  form.append(source, question, ask, stop);
  form.onsubmit = (event) => event.preventDefault();
  const status = el.appendChild(document.createElement("p"));
  status.setAttribute("role", "status");
  // Announced when it is complete, not for every piece.
  const answer = el.appendChild(document.createElement("div"));
  answer.style.whiteSpace = "pre-wrap";

  const buttons = (busy: boolean) => {
    ask.disabled = busy;
    stop.disabled = !busy;
  };

  async function context() {
    if (source.value === "selection") {
      // Only from the note beside the panel, and only as it was selected:
      // isValid is false once the text has changed or is gone.
      const selection = chosen().filter((item) => item.doc === docId);
      const text = ctx.selection.isValid(selection)
        ? selection.map((item) => item.selected).join("\n")
        : "";
      return text ? [{ label: "Selection", text }] : [];
    }
    const blocks = await ctx.docs.readBlocks({ id: props.workspaceId }, docId!);
    const text = (blocks ?? [])
      .flatMap((block) => (block.text ? [block.text] : []))
      .join("\n");
    return text ? [{ label: "Note", text }] : [];
  }

  async function run() {
    if (running) return;
    const own = (running = new AbortController());
    // Another note, or a closed panel, ends this run. It may still be waiting,
    // and the status then belongs to what came after it.
    const left = () => running !== own;
    buttons(true);
    answer.textContent = "";
    status.textContent = "Reading";
    try {
      // The user can take AI away again in Settings.
      const allowed = await ctx.permissions.request("ai.generate");
      if (left()) return;
      if (!allowed) {
        status.textContent = messages.permission_denied;
        return;
      }
      const available = await ctx.ai.availability();
      if (left()) return;
      if (!available.available) {
        status.textContent = messages.unavailable;
        return;
      }
      const sent = await context();
      if (left()) return;
      if (!sent.length) {
        status.textContent = "There is no text to send.";
        return;
      }
      status.textContent = "Writing";
      for await (const part of ctx.ai.stream({
        prompt: question.value || "Summarise this.",
        context: sent,
        signal: AbortSignal.any([own.signal, props.view.signal]),
      })) {
        if (!left()) answer.textContent += part;
      }
      if (!left()) status.textContent = "Done";
    } catch (error) {
      if (left() || props.view.signal.aborted) return;
      // Text that came before a failure stays, marked as incomplete.
      const partial = answer.textContent ? " The answer is incomplete." : "";
      if (error instanceof AIError) {
        const wait = error.retryAfterMs
          ? ` Try again in ${Math.ceil(error.retryAfterMs / 1000)} seconds.`
          : "";
        status.textContent = messages[error.code] + wait + partial;
      } else if (own.signal.aborted) {
        status.textContent = messages.cancelled + partial;
      } else {
        status.textContent = messages.tool_failed + partial;
        ctx.log.warn("Ask failed", error);
      }
    } finally {
      if (running === own) {
        running = undefined;
        buttons(false);
      }
    }
  }

  buttons(false);
  return {
    update(next: ViewProps) {
      if (next.workspaceId !== props.workspaceId) return false;
      if (next.docId !== docId) {
        // The answer was about the other note. The question stays.
        docId = next.docId;
        running?.abort();
        running = undefined;
        buttons(false);
        answer.textContent = "";
        status.textContent = "";
      }
    },
    dispose() {
      running?.abort();
      running = undefined;
      el.replaceChildren();
    },
  };
}

function tools(ctx: PluginContext) {
  ctx.ai.registerTool({
    id: "org.example.assistant.outline",
    description: "List the headings of the open note.",
    kind: "read",
    inputSchema: noArguments,
    outputSchema: {
      type: "object",
      properties: {
        headings: {
          type: "array",
          maxItems: 100,
          items: { type: "string", maxLength: 500 },
        },
      },
      required: ["headings"],
      additionalProperties: false,
    },
    // Chat drops the answer if the note changes while it is used.
    dependsOn: "document",
    async run(_input, tool) {
      const doc = await tool.docs.get(tool.workspace, tool.docId);
      const headings = doc
        .blocks()
        .filter((block) => /^h[1-6]$/.test(String(block.props.type)))
        .map((block) => block.text.slice(0, 500));
      return { headings: headings.slice(0, 100) };
    },
  });
  ctx.ai.registerTool({
    id: "org.example.assistant.retitle",
    description: "Propose a new first heading for the open note.",
    kind: "propose-edit",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string", maxLength: 200 } },
      required: ["title"],
      additionalProperties: false,
    },
    async run({ title }, tool) {
      const doc = await tool.docs.get(tool.workspace, tool.docId);
      const heading = doc
        .blocks()
        .find((block) => /^h[1-6]$/.test(String(block.props.type)));
      // The user sees the old and the new text, and the host applies it only
      // if the heading still is what was read here.
      return {
        summary: heading ? "Rename the first heading" : "Add a heading",
        operations: [
          heading
            ? {
                type: "text.replace" as const,
                blockId: heading.id,
                start: 0,
                expected: heading.text,
                replacement: title,
              }
            : {
                type: "block.insert" as const,
                blocks: [
                  {
                    flavour: "affine:paragraph" as const,
                    props: { type: "h1" as const },
                    text: title,
                  },
                ],
              },
        ],
      };
    },
  });
}
