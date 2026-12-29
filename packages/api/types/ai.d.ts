import type { AIControls } from "./ai-controls.js";
import type { AIInterface } from "./ai-interface.js";
import type { AIReviewRequest, AIReviewResult } from "./ai-review.js";
import type { AITool, AIToolSchema } from "./ai-tools.js";
import type { Disposable, Json } from "./common.js";
import { PluginError } from "./errors.js";

/**
 * Codes that end a request although the model answered:
 *
 * - `limit_exceeded`: the answer passed `maxOutputChars`, or a token limit of
 *   the server or model cut it off. Ask for less.
 * - `filtered`: the provider refused, or its content filter withheld text.
 *   The same request will probably fail again.
 * - `provider`: the provider failed, stopped early or sent no text.
 * - `invalid_output`: the model called a tool that you did not offer, or its
 *   arguments or its value do not fit the schema. `message` names the place.
 *   Trying again often helps.
 *
 * Codes that say nothing about the request, so the same one can be retried:
 *
 * - `offline`: this device has no network connection.
 * - `timeout`: the server or model took too long.
 * - `transport`: the server could not be reached or the connection broke.
 * - `rate_limited`: too many requests at the moment. Wait for `retryAfterMs`,
 *   if the server gave it.
 * - `busy`: your plugin has two requests running, or all plugins have four.
 *
 * `quota` means that the account allowance or the daily extension limit
 * is used up. Check `controls` for the next daily reset.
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
  | "rate_limited"
  | "timeout"
  | "transport"
  | "provider"
  | "filtered"
  | "invalid_output"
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
/** What `openChat` puts into the message box. */
export interface AIChatDraft {
  /** The question, up to 8000 characters. */
  prompt?: string;
  /** Text that the question is about, shown above the message box. Up to 8
   * items, with 32,768 characters together. */
  context?: { label: string; text: string }[];
}
/** A PluginError from ctx.ai or an AI action, with codes specific to AI. */
export class AIError extends PluginError {
  constructor(
    code: AIErrorCode,
    message: string,
    options?: { retryAfterMs?: number; cause?: unknown },
  );
  readonly name: "AIError";
  readonly code: AIErrorCode;
  /**
   * What exactly is wrong with a request, schema or answer, for your log. It
   * names a place such as `messages[2]`, and quotes no content.
   */
  readonly detail?: string;
}
export type AIAvailability =
  | {
      available: true;
      /** `chat()` works here. Missing on an older server, which has only text. */
      chat?: true;
      /** The longest request in UTF-16 units. 32,768 if it is missing. */
      maxInputChars?: number;
      /**
       * Present only for a server that cannot report why an answer ended. A
       * cut-off answer then looks complete, so ask the user to check the end.
       */
      finishReason?: "unknown";
    }
  | { available: false; reason: AIErrorCode };
export interface AIRequestLimits {
  /**
   * `document`, the default, ends the request with `stale_context` when the
   * user opens another note. Use `workspace` for work that is not about the
   * open note. Both end when the workspace closes or the account changes.
   */
  scope?: "document" | "workspace";
  signal?: AbortSignal;
  /**
   * The longest silence, from 1 to 60,000. The default is 30,000. Every sign of
   * life starts it again. While the model thinks or writes a tool call, the
   * server gives one every 5 seconds. It also limits how long you may take for
   * one chunk. The host adds time for sending a large request, so that only
   * `maxDurationMs` limits the sending of large files.
   */
  timeoutMs?: number;
  /**
   * The longest time in all, from 1 to 300,000. The default is 120,000. Only
   * this stops a model that hangs while its server still answers. It includes
   * the sending: with 10 MB of files, the default needs an uplink of more than
   * 1 Mbit/s, and the maximum more than 0.4 Mbit/s.
   */
  maxDurationMs?: number;
  /** From 1 to 32,768. The default is 8192. */
  maxOutputChars?: number;
}
export interface AIRequest extends AIRequestLimits {
  prompt: string;
  context: readonly { label: string; text: string }[];
}

/** One call of a tool. `input` fits the tool's `inputSchema`. */
export interface AIToolCall {
  id: string;
  name: string;
  input: Json;
}
export type AIMessage =
  | { role: "user"; content: string; attachments?: readonly Blob[] }
  | { role: "assistant"; content: string; toolCalls?: readonly AIToolCall[] }
  /**
   * The result of a call. Each call of an assistant message needs one, before
   * the next user or assistant message. Set `isError` if the tool failed, and
   * say why in `content`.
   */
  | { role: "tool"; toolCallId: string; content: string; isError?: boolean };
export interface AIChatTool {
  /** A letter, then up to 63 letters, digits, `.`, `:`, `_` and `-`. */
  id: string;
  /** Tells the model when to use it. At most 1000 characters. */
  description: string;
  inputSchema: AIToolSchema;
}
export interface AIChatRequest extends AIRequestLimits {
  /** The whole conversation. Neither the host nor the server remembers it. */
  messages: readonly AIMessage[];
  /** How the model should behave. AFFiNE adds no character or format of its own. */
  instructions?: string;
  /** At most 32. The model asks for them, and you run them. */
  tools?: readonly AIChatTool[];
  /** Get one value of this form instead of text. */
  responseSchema?: AIToolSchema;
  /**
   * Files for the last user message. PNG, JPEG, WebP, GIF and PDF, together with
   * those in `messages` at most 16 files and 10 MB. The model has to support them.
   */
  attachments?: readonly Blob[];
}
export interface AIUsage {
  inputTokens: number;
  outputTokens: number;
  /** The part of `inputTokens` that the provider had in its cache. */
  cachedInputTokens?: number;
}
export type AIChatEvent =
  /** The next piece of the answer. Not sent with `responseSchema`. */
  | { type: "text"; text: string }
  | ({ type: "tool-call" } & AIToolCall)
  /** Fits `responseSchema`. Use `FromSchema` for its type. */
  | { type: "object"; value: Json }
  /**
   * Always the last event. After `tool-calls`, add the results to the messages
   * and call `chat()` again. `usage` is missing if the provider did not tell it.
   */
  | { type: "finish"; reason: "stop" | "tool-calls"; usage?: AIUsage };

export interface AIQuota {
  used: number;
  /** `null` without a limit. */
  limit: number | null;
}

/**
 * `supports("ai-chat")` covers `chat`, `quota`, `onDidChangeAvailability`, and
 * `scope` and `maxDurationMs` of a request. Earlier hosts lack them. Whether the
 * server can answer `chat()` is another question, which `availability()` answers.
 */
export interface AI extends AIInterface, AIControls {
  /** Asks the server. Use it before you offer something, not before each request. */
  availability(options?: { signal?: AbortSignal }): Promise<AIAvailability>;
  /**
   * Fires once when AI may have started or stopped to work: after signing in or
   * out, going offline or online, or when another workspace opens. Hosts with
   * AI controls also signal local policy changes, exhaustion and the UTC reset.
   * Call `availability()` then. The event cannot see server quota changes.
   */
  onDidChangeAvailability(fn: () => void): Disposable;
  /**
   * How many requests the account has used of its allowance on this server.
   * The allowance does not start again at some date. Requests with the user's
   * own key do not count. `undefined` if the server has no quota.
   */
  quota(options?: { signal?: AbortSignal }): Promise<AIQuota | undefined>;
  /**
   * One answer to a conversation. Text arrives as it is written and is
   * provisional until `finish`. Tool calls and the object arrive only after the
   * whole answer has been checked. The request is over then, so your tools can
   * take their time and send requests of their own.
   *
   * ```ts
   * const messages: AIMessage[] = [{ role: "user", content: question }];
   * for (let step = 0; step < 8; step++) {
   *   const toolCalls: AIToolCall[] = [];
   *   let content = "";
   *   for await (const event of ctx.ai.chat({ messages, tools, signal })) {
   *     if (event.type === "text") content += event.text;
   *     if (event.type === "tool-call") {
   *       toolCalls.push({ id: event.id, name: event.name, input: event.input });
   *     }
   *   }
   *   if (!toolCalls.length) return content;
   *   messages.push({ role: "assistant", content, toolCalls });
   *   for (const call of toolCalls) {
   *     messages.push({ role: "tool", toolCallId: call.id, content: await run(call) });
   *   }
   * }
   * ```
   *
   * Rejects with `unavailable` on servers without `availability().chat`. Each
   * call counts once against the allowance.
   */
  chat(request: AIChatRequest): AsyncIterableIterator<AIChatEvent>;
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
  /**
   * Shows changes of notes, or something that the plugin wants to do, in the
   * review dialog of the host, and resolves once the user has answered. Nothing
   * happens before that. Changes need `workspace.write`, and no AI has to be
   * involved. Needs `supports("ai-review")`.
   *
   * ```ts
   * const { status, undo } = await ctx.ai.review({
   *   summary: "Rename the tag in 3 notes",
   *   documents: notes.map(({ id, line }) => ({
   *     docId: id,
   *     operations: [
   *       { type: "text.replace", blockId: line, start: 0, expected: "#old", replacement: "#new" },
   *     ],
   *   })),
   * });
   * ```
   *
   * All notes are checked before the first is written. A plan that is already out
   * of date resolves with "stale" and asks nothing. Rejects with an AIError if
   * the request is not valid (`invalid_request`), if the user may not change a
   * note (`permission_denied`), if another review of this plugin is open (`busy`)
   * and if `signal` aborts (`cancelled`). Chat tools cannot call it.
   */
  review(request: AIReviewRequest, options?: { signal?: AbortSignal }): Promise<AIReviewResult>;
  /**
   * Opens AFFiNE chat with a text in its message box. The user reads it, changes
   * it and decides whether to send it: this sends nothing. What the user had
   * typed there stays, and the text goes below it. Needs no capability, but
   * `supports("ai-chat-surfaces")`.
   *
   * The chat opens beside the open note, or else on its own page. Phones have no
   * such page. Resolves with false if no chat could take the text, for example
   * because AI is turned off. Chat tools cannot call it.
   */
  openChat(options?: AIChatDraft, request?: { signal?: AbortSignal }): Promise<boolean>;
}
