import type { Disposable } from "./common.js";

/** The active note at the time the host checked access. */
export interface DocumentHeaderTarget {
  workspaceId: string;
  docId: string;
  readOnly: boolean;
}

export interface DocumentHeaderContent {
  /** Up to four other note IDs, in order. The host resolves titles and
   * navigation. Hidden notes never contribute a title or a link. */
  breadcrumbs?: readonly string[];
  /** A localized, plain-text status, independent of color. */
  indicator?: {
    label: string;
    tone?: "neutral" | "positive" | "warning" | "critical";
  };
  /** Up to four compact controls. IDs must be unique within this response. */
  controls?: readonly {
    id: string;
    label: string;
    /** A toggle when supplied. */
    pressed?: boolean;
    disabled?: boolean;
    /** Requires workspace.write and the user's current document edit rights. */
    write?: boolean;
  }[];
}

type Result = DocumentHeaderContent | null | undefined;

export interface DocumentHeaderProvider {
  /** Unique within the extension. */
  id: string;
  /** Return null to hide this contribution. Called on mount, note changes
   * and refresh. Abort work promptly when the signal fires. */
  provide(
    target: DocumentHeaderTarget,
    signal: AbortSignal,
  ): Result | Promise<Result>;
  /** Required when returning controls. Runs after fresh access checks. */
  run?(
    target: DocumentHeaderTarget,
    id: string,
    signal: AbortSignal,
  ): void | Promise<void>;
}

export interface DocumentHeaderRegistration extends Disposable {
  /** Refresh after a change outside the document, such as a plugin setting. */
  refresh(): void;
}

/** Feature document-header. Requires notes.read. */
export interface DocumentHeader {
  register(provider: DocumentHeaderProvider): DocumentHeaderRegistration;
}
