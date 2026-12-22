import type { Json } from "./common.js";

export type AIToolSchema = { description?: string } & (
  | { oneOf: AIToolSchema[] }
  | { type: "string"; maxLength: number; minLength?: number; enum?: string[] }
  | { type: "number" | "integer"; minimum?: number; maximum?: number }
  | { type: "boolean" | "null" }
  | { type: "array"; items: AIToolSchema; maxItems: number; minItems?: number }
  | {
      type: "object";
      properties: Record<string, AIToolSchema>;
      required: string[];
      additionalProperties: false;
    }
);
export interface AIToolContext {
  readonly signal: AbortSignal;
  readonly workspaceId: string;
  readonly docId: string;
}
export interface AITool {
  id: string;
  description: string;
  kind: "read" | "propose-edit";
  editor?: "page" | "edgeless";
  inputSchema: AIToolSchema;
  outputSchema: AIToolSchema;
  run(input: Json, context: AIToolContext): Json | Promise<Json>;
}
