import type { AIActionPlan, AIEditPlan, AIReviewStatus } from "./ai-review.js";
import type { DocAccess } from "./access.js";
import type { Json, Workspace } from "./common.js";
import type { DocMetadata } from "./doc-metadata.js";
import type { DocReads } from "./doc-reads.js";
import type { DocHandle } from "./docs.js";
import type { LocalCollection, LocalStorage } from "./local.js";
import type { DocReferences, Search } from "./search.js";
import type { DocRecords, PluginStorage, Settings } from "./storage.js";

/** The part of JSON Schema that tools can use. AI.md lists the limits. */
export type AIToolSchema = { description?: string } & (
  | { oneOf: readonly AIToolSchema[] }
  | { type: "string"; maxLength: number; minLength?: number; enum?: readonly string[] }
  | { type: "number" | "integer"; minimum?: number; maximum?: number }
  | { type: "boolean" | "null" }
  | { type: "array"; items: AIToolSchema; maxItems: number; minItems?: number }
  | {
      type: "object";
      properties: Readonly<Record<string, AIToolSchema>>;
      required: readonly string[];
      additionalProperties: false;
    }
);

/**
 * The type of the values that fit a schema. `Json` if it is not known. Write a
 * schema in its own constant with `as const`. TypeScript otherwise forgets what
 * is in `required`, and every property is optional here.
 */
export type FromSchema<S> = [AIToolSchema] extends [S]
  ? Json
  : S extends { oneOf: readonly (infer Branch)[] }
    ? FromSchema<Branch>
    : S extends { type: "string"; enum: readonly (infer Choice)[] }
      ? Choice
      : S extends { type: "string" }
        ? string
        : S extends { type: "number" | "integer" }
          ? number
          : S extends { type: "boolean" }
            ? boolean
            : S extends { type: "null" }
              ? null
              : S extends { type: "array"; items: infer Item }
                ? FromSchema<Item>[]
                : S extends {
                      type: "object";
                      properties: infer Properties;
                      required: readonly (infer Required)[];
                    }
                  ? FromProperties<Properties, RequiredKeys<Properties, Required>>
                  : Json;
/** A list of any strings only requires the keys of a record, which are any too. */
type RequiredKeys<Properties, Required> = string extends Required
  ? Extract<string, keyof Properties>
  : Required;
type FromProperties<Properties, Required> = {
  -readonly [Key in keyof Properties as Key extends Required ? Key : never]: FromSchema<
    Properties[Key]
  >;
} & {
  -readonly [Key in keyof Properties as Key extends Required ? never : Key]?: FromSchema<
    Properties[Key]
  >;
} extends infer Value
  ? { [Key in keyof Value]: Value[Key] }
  : never;

/** A note that a tool can read and not change. */
export interface AIToolDoc extends Pick<
  DocHandle,
  "id" | "blocks" | "block" | "image" | "textRuns" | "parent" | "customBlock"
> {
  records(id: string): Pick<ReturnType<DocRecords["records"]>, "keys" | "get" | "entries">;
}
export interface AIToolDocs
  extends DocAccess, Pick<DocMetadata, "title" | "list">, DocReferences {
  scan: DocReads["scan"];
  readBlocks: DocReads["readBlocks"];
  /** As `ctx.docs.get`, without waiting for the right to write. */
  get(ws: Workspace, id: string, options?: { signal?: AbortSignal }): Promise<AIToolDoc>;
  current(options?: { signal?: AbortSignal }): Promise<AIToolDoc | undefined>;
}
export interface AIToolStorage {
  device: Pick<PluginStorage["device"], "get" | "entries">;
  workspace: Pick<PluginStorage["workspace"], "get" | "entries">;
  user: Pick<PluginStorage["user"], "get" | "entries">;
  local: Pick<LocalStorage, "collections"> & {
    /** Pass the options that the rest of the plugin uses, with `migrate`. */
    open(
      ...args: Parameters<LocalStorage["open"]>
    ): Promise<Pick<LocalCollection, "keys" | "get" | "entries" | "history">>;
  };
  blobs: Pick<PluginStorage["blobs"], "get">;
}

/**
 * What a tool works with. Everything here only reads, needs the same
 * capabilities as in PluginContext, and ends with the call: later uses throw.
 * `ctx.env.supports("ai-tool-context")` tells whether the host passes more than
 * `signal`, `workspaceId` and `docId`.
 *
 * Use this instead of `ctx`. Until its first `await`, a handler cannot write,
 * use storage or settings, run commands, start AI or reach the network through
 * `ctx`, nor through the exports of another plugin: those calls fail with
 * `permission_denied`. After an `await` the host cannot tell the handler from
 * the rest of the plugin, which keeps working for the user meanwhile. So this
 * prevents mistakes and is no sandbox. A tool that changes something anyway
 * breaks what the user was told.
 */
export interface AIToolContext {
  /** Aborts when the call is over: at Stop, after ten seconds, when the user
   * opens another note, and as `dependsOn` says. All waiting done through this
   * object ends with it. Pass it to anything else that waits. */
  readonly signal: AbortSignal;
  readonly workspaceId: string;
  /** The note beside the chat. */
  readonly docId: string;
  readonly workspace: Workspace;
  readonly docs: Readonly<AIToolDocs>;
  readonly search: Readonly<Pick<Search, "query">>;
  readonly storage: Readonly<AIToolStorage>;
  readonly settings: Readonly<Pick<Settings, "get">>;
  /** For the credentials of a service. Only with `network: true`. */
  readonly secrets: Readonly<{ get(key: string): Promise<string | undefined> }>;
  /**
   * `fetch` as in PluginContext.net, only with `network: true`. The host never
   * asks the user about a server here, because the text of a note can make the
   * model name one. Servers must be in `hosts` or allowed before.
   */
  readonly net: Readonly<{ fetch(url: string | URL, init?: RequestInit): Promise<Response> }>;
}

/**
 * What a tool with `scope: "workspace"` works with. There may be no note beside
 * the chat, so `docId` can be missing and `docs.current()` can give undefined.
 */
export interface AIWorkspaceToolContext extends Omit<AIToolContext, "docId"> {
  readonly docId?: string;
}

/**
 * How chat shows a result to the user, in place of the raw data. The model gets
 * it too, so do not repeat it in the result.
 */
export interface AIToolDisplay {
  /** One line, up to 200 characters. */
  title?: string;
  /** Up to 8000 characters. The host draws it as `ctx.ui.renderMarkdown` does:
   * HTML stays text, and only safe links work. */
  markdown?: string;
  /** Buttons that open a note, up to 20. The host leaves out notes that are
   * gone or that the user may not read. */
  links?: { docId: string; blockId?: string; label: string }[];
}
/** A result that is an object can say how chat shows it. */
export type AIToolResult<Value> = Value extends readonly unknown[]
  ? Value
  : Value extends object
    ? Value | (Value & { display?: AIToolDisplay })
    : Value;

interface AIToolBase<Input extends AIToolSchema, Output extends AIToolSchema> {
  /** Lower case. If the manifest declares any `aiTools`, it must declare this
   * one with the same description, kind, scope, editor, network and inputSchema. */
  id: string;
  /**
   * For the model, up to 400 characters. A plugin registers up to 16 tools, and
   * one call takes up to 16 KiB of arguments, returns up to 64 KiB and has ten
   * seconds (`aiLimits.tool`).
   */
  description: string;
  /** Offer it only in this view. */
  editor?: "page" | "edgeless";
  /** Describes an object. The host checks arguments before it calls `run`. */
  inputSchema: Input;
  /**
   * The tool contacts servers, which needs the `net` capability. The host asks
   * the user before the first call, or earlier if the plugin requests the
   * permission "ai.tools.network".
   */
  network?: boolean;
}
/** Answers a question of the model. */
export interface AIReadTool<
  Input extends AIToolSchema = AIToolSchema,
  Output extends AIToolSchema = AIToolSchema,
> extends AIToolBase<Input, Output> {
  kind: "read";
  /** The default: the tool is about the note beside the chat. */
  scope?: "document";
  outputSchema: Output;
  /**
   * Discard the answer if this changes while the tool runs, or since the model
   * called it. The model is then told to try again. "document" is any change of
   * the note's content, also by other people, and "selection" is what the user
   * has selected. Without this, only another note, account, chat or version of
   * the tool does it.
   */
  dependsOn?: "selection" | "document";
  /**
   * `input` is frozen. A failure reaches the model as a code alone. To tell it
   * what was wrong with its arguments, throw
   * `new PluginError("invalid", message)`. The model, and so the AI provider,
   * gets the first 300 characters of that message. Errors of the host never
   * send their text.
   */
  run(
    input: FromSchema<Input>,
    tool: AIToolContext,
  ): AIToolResult<FromSchema<Output>> | Promise<AIToolResult<FromSchema<Output>>>;
}
/**
 * Answers a question about the whole workspace, such as which cards are due.
 * Chat offers it without an open note too, as on its own page. Needs
 * `supports("ai-chat-surfaces")`: older hosts treat it as a tool for the note
 * beside the chat, and refuse a manifest that declares a `scope`.
 *
 * Reading a note through `docs` needs the user's right to read it, as always.
 */
export interface AIWorkspaceReadTool<
  Input extends AIToolSchema = AIToolSchema,
  Output extends AIToolSchema = AIToolSchema,
> extends AIToolBase<Input, Output> {
  kind: "read";
  scope: "workspace";
  editor?: undefined;
  dependsOn?: undefined;
  outputSchema: Output;
  /** As for a read tool. */
  run(
    input: FromSchema<Input>,
    tool: AIWorkspaceToolContext,
  ): AIToolResult<FromSchema<Output>> | Promise<AIToolResult<FromSchema<Output>>>;
}
/**
 * A schema of the plan that `run` returns. The host knows and checks plans
 * itself, so leave `outputSchema` out of a proposal, unless the plugin also has
 * to work in hosts without `supports("ai-review")`. They need one for
 * "propose-edit". A schema that no plan fits is refused.
 */
export type AIPlanSchema<S extends AIToolSchema> = [AIToolSchema] extends [S]
  ? S
  : S extends { type: "object"; properties: infer Properties }
    ? "summary" extends keyof Properties
      ? S
      : never
    : never;
/** Suggests a change that the user reviews. Needs `workspace.write`. */
export interface AIEditTool<
  Input extends AIToolSchema = AIToolSchema,
  Output extends AIToolSchema = AIToolSchema,
> extends AIToolBase<Input, Output> {
  kind: "propose-edit";
  scope?: "document";
  /** Leave it out. See `AIPlanSchema`. */
  outputSchema?: AIPlanSchema<Output>;
  /**
   * As for a read tool. While this runs, any change of the note, the selection,
   * the view or the focus of the window ends the call. Afterwards only what the
   * plan names has to stay as it is.
   */
  run(input: FromSchema<Input>, tool: AIToolContext): AIEditPlan | Promise<AIEditPlan>;
  /** Called once when the proposal has ended, with the arguments of `run`. */
  onSettled?(status: AIReviewStatus, input: FromSchema<Input>): void | Promise<void>;
}
/**
 * Suggests that the plugin does something itself, such as adding a reminder. The
 * user reads the details first. Needs `supports("ai-review")`; register it only
 * then.
 */
export interface AIActionTool<
  Input extends AIToolSchema = AIToolSchema,
  Output extends AIToolSchema = AIToolSchema,
> extends AIToolBase<Input, Output> {
  kind: "propose-action";
  scope?: "document";
  /** Leave it out. See `AIPlanSchema`. */
  outputSchema?: AIPlanSchema<Output>;
  dependsOn?: "selection" | "document";
  /** Says what `confirm` would do. It must not do it, and can only read. */
  run(input: FromSchema<Input>, tool: AIToolContext): AIActionPlan | Promise<AIActionPlan>;
  /**
   * Does it. Runs at most once for each proposal, after the user has agreed, and
   * may use all of `ctx`. `signal` aborts when the plugin stops, and after a
   * minute.
   */
  confirm(input: FromSchema<Input>, options: { signal: AbortSignal }): void | Promise<void>;
  onSettled?(status: AIReviewStatus, input: FromSchema<Input>): void | Promise<void>;
}
export type AITool<
  Input extends AIToolSchema = AIToolSchema,
  Output extends AIToolSchema = AIToolSchema,
> =
  | AIReadTool<Input, Output>
  | AIWorkspaceReadTool<Input, Output>
  | AIEditTool<Input, Output>
  | AIActionTool<Input, Output>;

/**
 * Returns the tool unchanged, with the types of `run` taken from its schemas.
 * `registerTool` does the same for a tool that is written in the call.
 */
export function defineAITool<const Input extends AIToolSchema, const Output extends AIToolSchema>(
  tool: AIReadTool<Input, Output>,
): AIReadTool<Input, Output>;
export function defineAITool<const Input extends AIToolSchema, const Output extends AIToolSchema>(
  tool: AIWorkspaceReadTool<Input, Output>,
): AIWorkspaceReadTool<Input, Output>;
export function defineAITool<const Input extends AIToolSchema, const Output extends AIToolSchema>(
  tool: AIEditTool<Input, Output>,
): AIEditTool<Input, Output>;
export function defineAITool<const Input extends AIToolSchema, const Output extends AIToolSchema>(
  tool: AIActionTool<Input, Output>,
): AIActionTool<Input, Output>;
