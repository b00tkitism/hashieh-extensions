import type { Workspace } from "./common.js";

/** A declaration on the record type that owns this relationship. Only record
 * endpoints carry fromType/toType, naming types registered in this package. */
export interface RecordRelationship {
  key: string;
  from: "record" | "note" | "block";
  fromType?: string;
  to: "record" | "note" | "block";
  toType?: string;
  /** In one-to-many, a target can have only one source. */
  cardinality: "one-to-many" | "many-to-many";
}
export type RelationshipEndpoint =
  | { kind: "note"; docId: string }
  | { kind: "block"; docId: string; blockId: string }
  | { kind: "record"; type: string; id: string };
export interface RelationshipDraft {
  type: string;
  key: string;
  from: RelationshipEndpoint;
  to: RelationshipEndpoint;
}
export interface RecordEdge extends RelationshipDraft {
  workspaceId: string;
  extensionId: string;
  /** Immutable edge ID. A new link gets a fresh ID even with the same endpoints. */
  id: string;
  /** A missing block on a note that remains readable. */
  missing: readonly ("from" | "to")[];
}
export interface RecordRelationships {
  /** Ask an administrator to remove links to permanently deleted notes
   * for this type. Returns a count, zero when nothing needs review.
   * Inaccessible or trashed notes alone never authorize removing a link. */
  removeMissing(
    ws: Workspace,
    type: string,
    options?: { signal?: AbortSignal },
  ): Promise<number | "cancelled">;
  list(
    ws: Workspace,
    selector: {
      type: string;
      key: string;
      side: "from" | "to";
      endpoint: RelationshipEndpoint;
    },
    options?: { signal?: AbortSignal },
  ): Promise<RecordEdge[]>;
  link(
    ws: Workspace,
    draft: RelationshipDraft,
    options?: { signal?: AbortSignal },
  ): Promise<RecordEdge | "cancelled">;
  unlink(
    ws: Workspace,
    edge: RecordEdge,
    options?: { signal?: AbortSignal },
  ): Promise<"removed" | "cancelled">;
}
