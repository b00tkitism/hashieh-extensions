import type { AITool } from "./ai-tools.js";
import type { Disposable } from "./common.js";

export type AIErrorCode =
  | "cancelled"
  | "offline"
  | "unavailable"
  | "permission_denied"
  | "quota"
  | "timeout"
  | "transport"
  | "provider"
  | "invalid_request"
  | "limit_exceeded"
  | "stale_context"
  | "busy"
  | "tool_unavailable"
  | "invalid_schema"
  | "duplicate_request"
  | "stale_proposal"
  | "conflict"
  | "tool_failed";
export interface AIError extends Error {
  readonly name: "AIError";
  readonly code: AIErrorCode;
}
export type AIAvailability =
  | { available: true }
  | { available: false; reason: AIErrorCode };
export interface AIRequest {
  prompt: string;
  context: readonly { label: string; text: string }[];
  signal?: AbortSignal;
  timeoutMs?: number;
  maxOutputChars?: number;
}
export interface AI {
  availability(): Promise<AIAvailability>;
  stream(request: AIRequest): AsyncIterableIterator<string>;
  generate(request: AIRequest): Promise<string>;
  registerTool(tool: AITool): Disposable;
}
