/**
 * The limits of this version of the SDK, for example to cut context to size or
 * to show a counter. The host enforces its own, which a later one may raise, so
 * handle `limit_exceeded` and `invalid_request` as well.
 */
export declare const aiLimits: {
  /** `ctx.ai.stream`, `ctx.ai.generate` and `ctx.ai.chat`. */
  readonly request: {
    readonly contextItems: number;
    /** Each label of `context`. */
    readonly contextLabelChars: number;
    /**
     * The prompt and all context together, unless
     * `ctx.ai.availability().maxInputChars` says that the server takes more, up
     * to `maxInputChars`.
     */
    readonly inputChars: number;
    readonly maxInputChars: number;
    /** `AIRequest.maxOutputChars`. */
    readonly outputChars: AIRange;
    /** `AIRequest.timeoutMs`: the longest silence. */
    readonly timeoutMs: AIRange;
    /** `AIRequest.maxDurationMs`: the whole request. */
    readonly maxDurationMs: AIRange;
    /** Requests at the same time. More are refused with `busy`. */
    readonly runningPerPlugin: number;
    /** For all plugins together. */
    readonly running: number;
  };
  /** Tools of `ctx.ai.registerTool`. */
  readonly tool: {
    readonly perPlugin: number;
    /** For all plugins together. */
    readonly registered: number;
    readonly runningPerPlugin: number;
    readonly running: number;
    readonly descriptionChars: number;
    /** The arguments from the model, as JSON. */
    readonly inputBytes: number;
    /** What `run` returns, as JSON. */
    readonly outputBytes: number;
    /** One invocation. */
    readonly timeoutMs: number;
  };
  /** `inputSchema`, `outputSchema` and `responseSchema`. */
  readonly schema: {
    /** The whole schema as JSON. */
    readonly bytes: number;
    readonly nodes: number;
    readonly depth: number;
    /** The largest `maxLength` of a string. */
    readonly stringChars: number;
    /** The largest `maxItems` of an array. */
    readonly arrayItems: number;
  };
  /** The `AIEditPlan` of a chat tool of the kind `propose-edit`. */
  readonly proposal: AIPlanLimits;
  /** A request of `ctx.ai.review`, which can be much larger. */
  readonly review: AIPlanLimits;
};
type AIRange = { readonly default: number; readonly max: number };
type AIPlanLimits = {
  readonly summaryChars: number;
  /** Notes. */
  readonly documents: number;
  /** In all notes together. */
  readonly operations: number;
  /** The plan as JSON. */
  readonly planBytes: number;
  /** A review that nobody answers ends with "stale". */
  readonly waitMs: number;
};
