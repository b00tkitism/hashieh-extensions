/** An authorized view of one mounted editor. These IDs are temporary.
 * Two panes showing one note have distinct instances. A mode switch can
 * replace the editor while keeping the pane. No editor internals are exposed. */
export interface EditorInstance {
  instanceId: string;
  paneId: string;
  docId: string;
  role: "editor" | "peek" | "preview";
  mode: "page" | "edgeless";
  split: boolean;
  /** True when this is the current view, even with focus in another control. */
  active: boolean;
  focused: boolean;
  /** Editor state only. Any write still requires its own access check. */
  readonly: boolean;
  ready: boolean;
}

export interface EditorChange {
  type: "created" | "ready" | "mode" | "focus" | "blur"
    | "activation" | "layout" | "readonly" | "disposed";
  instanceId: string;
}

/** Use the current list as the source of truth. A disposed ID can also mean
 * that the note was removed or can no longer be shared with the extension. */
export type EditorUpdate =
  | { status: "ready"; editors: EditorInstance[]; changes: EditorChange[] }
  | {
      status: "unavailable";
      code: "offline" | "timeout" | "permission_denied" | "limit" | "unavailable";
    };
