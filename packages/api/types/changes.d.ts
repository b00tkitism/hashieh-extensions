import type { Disposable, Workspace } from "./common.js";

export interface Change {
  docId: string;
  added: string[];
  changed: string[];
  removed: string[];
  origin?: string;
}
export interface DocChanges {
  transact(fn: () => void): void;
  onDidChange(fn: (event: Change) => void): Disposable;
}
export interface DocsChanges {
  onDidChange(ws: Workspace, fn: (event: Change) => void): Disposable;
}
