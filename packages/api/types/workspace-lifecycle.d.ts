/** A workspace chosen by the user. This does not grant access to its notes. */
export interface WorkspaceChoice {
  readonly id: string;
  readonly name?: string;
  readonly kind: "local" | "cloud";
}

export interface WorkspaceRequestOptions {
  /** Stop a pending choice or review. A committed creation or navigation cannot be undone. */
  readonly signal?: AbortSignal;
}

export interface WorkspaceOpenResult {
  /** Opening means that navigation was requested. Wait for onDidOpen to use the destination. */
  readonly status: "current" | "opening" | "cancelled";
}

/** Host-mediated actions available with the workspace-lifecycle feature. */
export interface WorkspaceLifecycle {
  /** The user chooses a workspace without navigating. Requires workspaces.open. */
  choose(options?: WorkspaceRequestOptions): Promise<WorkspaceChoice | null>;
  /** The user names and approves a new, empty workspace. Requires workspaces.create. */
  requestCreate(
    options?: WorkspaceRequestOptions,
  ): Promise<WorkspaceChoice | null>;
  /** The user reviews a switch to an existing workspace. Requires workspaces.open. */
  requestOpen(
    workspaceId: string,
    options?: WorkspaceRequestOptions,
  ): Promise<WorkspaceOpenResult>;
}
