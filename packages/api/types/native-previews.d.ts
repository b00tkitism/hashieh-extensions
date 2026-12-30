import type { Disposable, Json, Workspace } from "./common.js";
import type { RecordKey } from "./structured-records.js";

/** Check env.supports("record-references-live"). A record owned by this
 * extension in the current workspace. Both selected keys must be readable
 * text fields. Keep the stable type and ID, never a counter or a version. */
export interface StructuredReference extends RecordKey {
  kind: "structured";
  titleField: string;
  /** Omit this key when the underlying value can be missing. */
  previewField?: string;
}

/** Only an existing object in this workspace can be previewed. */
export type PreviewTarget =
  | StructuredReference
  | { kind: "note"; docId: string }
  | { kind: "block"; docId: string; blockId: string }
  | { kind: "record"; docId: string; blockId: string; key: string };

export interface PreviewOptions {
  /** Aborting also closes this request's mounted preview. */
  signal?: AbortSignal;
}

export interface PreviewEnd {
  /** The result describes only this request. A replacement's identity is private. */
  reason: "dismissed" | "replaced" | "expired" | "cancelled" | "changed";
}

export interface PreviewHandle {
  readonly id: string;
  /** Resolves once. The host can dismiss a preview at any time. */
  readonly closed: Promise<PreviewEnd>;
  /** Safe to call repeatedly. Never closes a replacement preview. */
  close(): void;
}

/** All strings are rendered as text, with the extension's name alongside. */
export interface RecordPreview {
  title: string;
  body?: string;
  details?: readonly { label: string; value: string }[];
}

/** Receives a detached copy of one of this extension's own record values. */
export type RecordPreviewProvider = (
  value: Json,
  signal: AbortSignal,
) => RecordPreview | Promise<RecordPreview>;

export interface NativePreviews {
  /** Needs notes.read. Registers one provider for this extension's record key. */
  registerRecord(key: string, render: RecordPreviewProvider): Disposable;
  /** Requires workbench.navigate and either records.read for a structured
   * reference or notes.read for note, block and block-record targets.
   * Resolves after the native viewer mounts. */
  open(
    ws: Workspace,
    target: PreviewTarget,
    options?: PreviewOptions,
  ): Promise<PreviewHandle>;
}
