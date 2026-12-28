import { PluginError } from "@hashieh-ext/api";
import type { AIEditOperation, AIToolSchema, PluginContext } from "@hashieh-ext/api";

const text = (maxLength: number): AIToolSchema => ({ type: "string", maxLength });
const object = (
  properties: Record<string, AIToolSchema>,
  required = Object.keys(properties),
): AIToolSchema => ({ type: "object", properties, required, additionalProperties: false });
const shapes = ["rect", "ellipse", "diamond", "triangle"];
const reference: AIToolSchema = { oneOf: [object({ key: text(64) }), object({ id: text(256) })] };
const output: AIToolSchema = object({
  summary: text(240),
  operations: {
    type: "array",
    minItems: 1,
    maxItems: 29,
    items: {
      oneOf: [
        object({
          type: { type: "string", maxLength: 30, enum: ["canvas.shape"] },
          key: text(64),
          shape: { type: "string", maxLength: 10, enum: shapes },
          text: text(200),
          filled: { type: "boolean" },
          bounds: {
            type: "array",
            minItems: 4,
            maxItems: 4,
            items: { type: "number", minimum: -1_000_000, maximum: 1_000_000 },
          },
        }),
        object({
          type: { type: "string", maxLength: 30, enum: ["canvas.connector"] },
          key: text(64),
          source: reference,
          target: reference,
          mode: { type: "string", maxLength: 20, enum: ["orthogonal"] },
        }),
      ],
    },
  },
});

type Diagram = {
  summary: string;
  nodes: { key: string; label: string; shape?: "rect" | "ellipse" | "diamond" | "triangle" }[];
  edges: { source: string; target: string }[];
  attachTo?: string;
};

function invalid(code = "invalid_request") {
  return Object.assign(new Error("Diagram proposal unavailable"), { name: "AIError", code });
}

/** Tells the model what to correct. */
function reject(message: string): never {
  throw new PluginError("invalid", message);
}

export function registerDiagramTool(ctx: PluginContext) {
  return ctx.ai.registerTool({
    id: "native-diagram",
    kind: "propose-edit",
    editor: "edgeless",
    description:
      "Propose an editable native AFFiNE diagram at the current canvas viewport, not inside an Excalidraw image. Supply up to 12 named nodes and 16 directed edges; optionally attach an existing unlocked native shape to the first node. A trusted user review must approve every change.",
    inputSchema: object(
      {
        summary: { type: "string", minLength: 1, maxLength: 240 },
        nodes: {
          type: "array",
          minItems: 1,
          maxItems: 12,
          items: object(
            {
              key: { type: "string", minLength: 1, maxLength: 64 },
              label: { type: "string", minLength: 1, maxLength: 200 },
              shape: { type: "string", maxLength: 10, enum: shapes },
            },
            ["key", "label"],
          ),
        },
        edges: {
          type: "array",
          maxItems: 16,
          items: object({ source: text(64), target: text(64) }),
        },
        attachTo: { type: "string", minLength: 1, maxLength: 256 },
      },
      ["summary", "nodes", "edges"],
    ),
    outputSchema: output,
    run(input, scope) {
      scope.signal.throwIfAborted();
      const canvas = ctx.canvas.current();
      if (
        !canvas ||
        !canvas.active ||
        canvas.workspaceId !== scope.workspaceId ||
        canvas.docId !== scope.docId ||
        canvas.readonly ||
        canvas.suspended
      ) {
        throw invalid("unavailable");
      }
      const args = input as Diagram;
      const keys = new Map<string, string>();
      for (const [index, node] of args.nodes.entries()) {
        if (
          !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(node.key) ||
          keys.has(node.key) ||
          !node.label.trim() ||
          !node.label.isWellFormed()
        )
          reject(
            `nodes[${index}] needs a unique key of letters, digits, "-" and "_" that starts with a letter, and a label`,
          );
        keys.set(node.key, `node-${index}`);
      }
      if (
        args.attachTo &&
        (!canvas.contains(args.attachTo) ||
          canvas.locked(args.attachTo) ||
          canvas.element(args.attachTo)?.kind !== "shape")
      )
        throw invalid("permission_denied");
      const [centerX, centerY] = canvas.viewport().center;
      const columns = Math.ceil(Math.sqrt(args.nodes.length));
      const rows = Math.ceil(args.nodes.length / columns);
      const left = centerX - (columns * 280 - 60) / 2;
      const top = centerY - (rows * 170 - 70) / 2;
      if (
        ![left, top, centerX, centerY].every(
          (value) => Number.isFinite(value) && Math.abs(value) <= 990_000,
        )
      )
        throw invalid();
      const operations: AIEditOperation[] = args.nodes.map((node, index) => ({
        type: "canvas.shape",
        key: keys.get(node.key)!,
        shape: node.shape ?? "rect",
        text: node.label.trim(),
        filled: true,
        bounds: [left + (index % columns) * 280, top + Math.floor(index / columns) * 170, 220, 100],
      }));
      const connections = new Set<string>();
      for (const [index, edge] of args.edges.entries()) {
        const source = keys.get(edge.source);
        const target = keys.get(edge.target);
        const key = `${source}:${target}`;
        if (!source || !target || source === target || connections.has(key))
          reject(`edges[${index}] must connect two different nodes by their keys, and only once`);
        connections.add(key);
        operations.push({
          type: "canvas.connector",
          key: `edge-${index}`,
          source: { key: source },
          target: { key: target },
          mode: "orthogonal",
        });
      }
      if (args.attachTo)
        operations.push({
          type: "canvas.connector",
          key: "attachment",
          source: { id: args.attachTo },
          target: { key: "node-0" },
          mode: "orthogonal",
        });
      scope.signal.throwIfAborted();
      return { summary: args.summary, operations };
    },
  });
}
