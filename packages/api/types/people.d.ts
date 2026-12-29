import type { Workspace } from "./common.js";
import type { User } from "./organisation.js";

export type ActiveMember = User & { status: "member" };
export type MemberLookup = ActiveMember | { status: "unavailable"; id: string };
export type MemberChoice = ActiveMember | { status: "cancelled" };

export interface PeoplePage {
  items: User[];
  /** Continue with the same workspace and query. Absence means the last page. */
  nextAfter?: string;
}

/** Online workspace members. Requires members.read and permission to view
 * members. Check env.supports("people-picker") before using these methods. */
export interface People {
  /** Match a displayed name (up to 128 characters). Results are in member ID
   * order. A page contains up to 20 people by default, with a limit of 1–50. */
  search(
    ws: Workspace,
    options?: {
      query?: string;
      after?: string;
      limit?: number;
      signal?: AbortSignal;
    },
  ): Promise<PeoplePage>;
  /** Unknown, departed, disabled and pending members all return unavailable.
   * Access failures and lost connections reject the request. */
  resolve(
    ws: Workspace,
    memberId: string,
    options?: { signal?: AbortSignal },
  ): Promise<MemberLookup>;
  /** Open the native member picker. The host checks the selected identity
   * again before returning. Dismissal returns cancelled. A changed selection
   * or a membership change rejects with stale. No membership changes. */
  pick(
    ws: Workspace,
    options?: { signal?: AbortSignal },
  ): Promise<MemberChoice>;
}
