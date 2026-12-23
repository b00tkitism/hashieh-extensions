import type { AITool, AIToolSchema } from "./ai-tools.js";
import type { Disposable } from "./common.js";
import { PluginError } from "./errors.js";

/**
 * Codes that end `generate()` and `stream()` although the model answered:
 *
 * - `limit_exceeded`: the answer passed `maxOutputChars`, or a token limit of
 *   the server or model cut it off. Ask for less.
 * - `filtered`: the provider refused, or its content filter withheld text.
 *   The same request will probably fail again.
 * - `provider`: the provider failed, stopped early or sent no text.
 *
 * Codes that say nothing about the request, so the same one can be retried:
 *
 * - `offline`: this device has no network connection.
 * - `timeout`: the server or model took too long.
 * - `transport`: the server could not be reached or the connection broke.
 *
 * `permission_denied` is never a network problem: the account, approval or
 * server changed, or the user has no right to use AI. `unavailable` means that
 * nobody is signed in to the workspace's server, or that it has no AI.
 */
export type AIErrorCode =
  | "cancelled"
  | "offline"
  | "unavailable"
  | "permission_denied"
  | "quota"
  | "timeout"
  | "transport"
  | "provider"
  | "filtered"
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
/** A PluginError from ctx.ai or an AI action, with codes specific to AI. */
export class AIError extends PluginError {
  constructor(
    code: AIErrorCode,
    message: string,
    options?: { retryAfterMs?: number; cause?: unknown },
  );
  readonly name: "AIError";
  readonly code: AIErrorCode;
}
export type AIAvailability =
  /**
   * `finishReason` is present only for a server that cannot report why an
   * answer ended. A cut-off answer then looks complete, so ask the user to
   * check the end of it.
   */
  | { available: true; finishReason?: "unknown" }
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
  /** Text is provisional until the iteration ends without an error. */
  stream(request: AIRequest): AsyncIterableIterator<string>;
  /** Resolves with a whole answer that is never empty, or rejects. */
  generate(request: AIRequest): Promise<string>;
  /**
   * Offer a tool to AFFiNE chat. Needs `ai.tools`, which the user can turn off
   * under Settings → Plugins → Details at any time. The tool is then hidden, but
   * registering it still works. `permissions.onDidChange` reports the change.
   *
   * If a call goes on for a second after its signal aborted, chat cannot use
   * that tool until the call ends. The plugin and its other tools continue.
   */
  registerTool<const Input extends AIToolSchema, const Output extends AIToolSchema>(
    tool: AITool<Input, Output>,
  ): Disposable;
}
