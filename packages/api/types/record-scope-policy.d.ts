import type { Workspace } from "./common.js";
import type { RuntimeRule, ScopedPolicy } from "./record-policy-rules.js";
import type { RecordRoleBinding } from "./structured-records.js";

export type RecordScopeAction = "membership" | "roles" | "rules" | "choices";

export interface RecordScopeDelegate {
  /** Unique across a policy. Recorded alongside the prior and new revisions. */
  id: string;
  accountId: string;
  actions: readonly RecordScopeAction[];
  /** Required for membership or roles. The first is the membership-only default. */
  roles?: readonly string[];
  /** Absolute Unix time in milliseconds. Further delegation is never implicit. */
  expiresAt: number;
  /** Follow the explicitly declared administrative parent chain. */
  descendants?: true;
}

export interface RecordChoiceOption {
  id: string;
  label: string;
  /** Permanent. Existing values remain interpretable until changed. */
  retired?: true;
}

export interface RecordScopeChoices {
  type: string;
  field: string;
  /** Ordered. Include the registered IDs and every previously published ID. */
  options: readonly RecordChoiceOption[];
}

export interface RecordScopeSettings {
  /** Only administrative grants can inherit. Membership stays explicit. */
  parent?: string;
  delegates?: readonly RecordScopeDelegate[];
  /** Each reader still needs current visibility of the record and its scope. */
  counterReaders?: readonly { type: string; counter: string; roles: readonly string[] }[];
  choices?: readonly RecordScopeChoices[];
}

export interface RecordScopeRevision {
  scope: string;
  policyVersion: string;
}

export interface RecordScopeCursor extends RecordScopeRevision {
  offset: number;
}

export interface RecordScopePage extends RecordScopeRevision {
  actions: readonly RecordScopeAction[];
  roles: readonly string[];
  expiresAt?: number;
  items: readonly RecordRoleBinding[];
  next?: RecordScopeCursor;
  /** Only the rules this caller can edit. */
  policies?: readonly ScopedPolicy[];
}

type Assignment = {
  accountId: string;
  role: string;
  /** Required for delegates and bounded by their grant. */
  expiresAt?: number;
};

export type RecordScopeChange =
  | ({ kind: "add" } & Assignment)
  | ({ kind: "assign"; previous: string } & Assignment)
  | { kind: "remove"; accountId: string; role: string }
  | { kind: "rules"; type: string; rules: readonly RuntimeRule[] | null }
  | ({ kind: "choices"; rules?: readonly RuntimeRule[] | null } & RecordScopeChoices);

export interface RecordScopeAdministration {
  /** Online, records.read + records.authorize. A cursor expires on policy change. */
  scopeMembers(
    ws: Workspace,
    request: { scope: string; after?: RecordScopeCursor; first?: number },
    options?: { signal?: AbortSignal }
  ): Promise<RecordScopePage>;
  /** Review the exact change. On stale, fetch the page again before retrying. */
  updateScope(
    ws: Workspace,
    update: { scope: string; expected: string; change: RecordScopeChange },
    options?: { signal?: AbortSignal }
  ): Promise<RecordScopeRevision | "cancelled">;
  /** Online, records.read. Choices are keyed by ID and returned in display order. */
  choiceValues(
    ws: Workspace,
    request: { scope: string; type: string; field: string },
    options?: { signal?: AbortSignal }
  ): Promise<RecordScopeRevision & RecordScopeChoices>;
}
