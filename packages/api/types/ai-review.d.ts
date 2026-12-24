import type { Block, NewBlock } from "./blocks.js";
import type { CanvasColor, CanvasElement, CanvasElementPatch } from "./canvas.js";
import type { DocMeta, DocMetaPatch } from "./doc-metadata.js";

/**
 * Changes for the user to review. Hosts without `supports("ai-review")` only
 * take `operations`, with `text.replace`, `canvas.shape` and `canvas.connector`.
 *
 * A plan that a chat tool returns is small: up to 8 notes, 32 operations and
 * 64 KiB as JSON (`aiLimits.proposal`). `ctx.ai.review` takes much more
 * (`aiLimits.review`). The summary has up to 400 characters.
 */
export type AIEditPlan =
  /** Changes of the note beside the chat. */
  | { summary: string; operations: AIEditOperation[] }
  /** Changes of any notes, which need not be open. All are applied, or none. */
  | { summary: string; documents: AIDocumentEdits[] };
export type AIDocumentEdits = {
  /** Name each note once. */
  docId: string;
  operations: AIEditOperation[];
};

/**
 * What the plugin has read of a block, at least one of these. The change is
 * refused if one of them is different by now. Of `props`, only those that you
 * give are compared.
 */
export type AIExpectedBlock = Partial<Pick<Block, "flavour" | "text" | "children" | "props">>;
/** Beside another block, or as the last one in a parent. */
export type AIBlockPlace = { before: string } | { after: string } | { parent: string };
type PartialElement<T> = T extends { kind: infer Kind } ? { kind: Kind } & Partial<T> : never;
/** What the plugin has read of an element. Only the given fields are compared. */
export type AIExpectedElement = PartialElement<CanvasElement>;

/** The `key` of a new shape, or the `id` of an element that exists. */
export type AICanvasReference =
  | { key: string; position?: [number, number] }
  | { id: string; position?: [number, number] };
/** A connector can also be joined to a new shape. */
export type AIElementPatch =
  | CanvasElementPatch
  | {
      kind: "connector";
      source?: AICanvasReference;
      target?: AICanvasReference;
    };

/**
 * One change. The user sees the old and the new values of each. Everything in a
 * note is one Undo step, except for `doc.meta`, which the Undo of the review
 * dialog takes back as well.
 */
export type AIEditOperation =
  | {
      type: "text.replace";
      blockId: string;
      start: number;
      expected: string;
      replacement: string;
    }
  | {
      type: "block.insert";
      /** Without it, at the end of the page. */
      at?: AIBlockPlace;
      blocks: NewBlock[];
    }
  | {
      type: "block.update";
      blockId: string;
      expected: AIExpectedBlock;
      /** As for `updateBlock`. */
      patch: Readonly<Record<string, unknown>>;
    }
  | { type: "block.move"; blockId: string; expected: AIExpectedBlock; to: AIBlockPlace }
  | {
      type: "block.delete";
      blockId: string;
      expected: AIExpectedBlock;
      /** Also delete the blocks below it. Without this, there must be none. */
      recursive?: boolean;
    }
  | {
      type: "doc.meta";
      /**
       * The old value of each field in `patch`. Leave out a field that has none.
       * `tags.add` and `tags.remove` need none, a whole list of tags does.
       */
      expected: Partial<DocMeta>;
      patch: DocMetaPatch;
    }
  | {
      type: "canvas.shape";
      key: string;
      shape: "rect" | "ellipse" | "diamond" | "triangle";
      bounds: [number, number, number, number];
      text?: string;
      filled?: boolean;
    }
  | {
      type: "canvas.connector";
      key: string;
      source: AICanvasReference;
      target: AICanvasReference;
      mode?: "straight" | "orthogonal" | "curve";
    }
  | {
      type: "canvas.frame";
      key: string;
      bounds: [number, number, number, number];
      title?: string;
      fill?: CanvasColor;
      /** Without it, the frame takes what lies inside of it. */
      children?: ({ key: string } | { id: string })[];
    }
  | {
      type: "canvas.update";
      id: string;
      expected: AIExpectedElement;
      patch: AIElementPatch;
    }
  | {
      type: "canvas.remove";
      id: string;
      expected: AIExpectedElement;
      /** "remove" takes connectors that end here too. Otherwise it is refused. */
      connectors?: "reject" | "remove";
      /** Of a frame. Needed if it is not empty. */
      contents?: "keep" | "remove";
    };

/** What the user reads before the plugin does something itself. */
export type AIActionDetail = {
  /** Up to 100 characters. */
  label: string;
  /** Plain text, up to 4,000 characters. */
  value: string;
};
export type AIActionPlan = { summary: string; details: AIActionDetail[] };

/**
 * How a review ended. "stale" means that a note, a permission or the account
 * changed meanwhile, or that nobody answered for five minutes. Read again and
 * make a new plan then.
 */
export type AIReviewStatus = "applied" | "rejected" | "stale" | "failed";
export type AIReviewRequest = {
  summary: string;
  /**
   * Up to 50 notes and 500 operations. The plan has at most 512 KiB as JSON, and
   * what the user is shown 1 MiB. Needs `workspace.write`.
   */
  documents?: AIDocumentEdits[];
  /** Runs once, after the user has agreed and all documents are written. */
  action?: {
    details: AIActionDetail[];
    /** `signal` aborts when the plugin stops, and after a minute. */
    confirm(options: { signal: AbortSignal }): void | Promise<void>;
  };
};
export type AIReviewResult = {
  status: AIReviewStatus;
  /** One for each document of the request, in its order. */
  results: {
    docId: string;
    /**
     * "unchanged" if the user or another document stopped it. "denied" if the
     * user may not change this note.
     */
    status: "applied" | "unchanged" | "stale" | "denied" | "failed";
  }[];
  /** How `action.confirm` ended, if there was an action. */
  action?: "applied" | "unchanged" | "failed";
  /** Why it is "stale" or "failed", if the host knows. */
  code?: string;
  /**
   * Takes back the changes of all documents, but never those of the action.
   * Rejects with `conflict` and changes nothing if someone has edited one of the
   * places since. Missing if nothing was written.
   */
  undo?(): Promise<void>;
};
