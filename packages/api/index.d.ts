import type { ComponentType } from "react";
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export interface Disposable {
  dispose(): void;
}
export interface Workspace {
  id: string;
  activeDocId?: string;
}
export interface Block {
  id: string;
  flavour: string;
  text: string;
  children: string[];
  props: Record<string, Json>;
}
export interface Change {
  docId: string;
  added: string[];
  changed: string[];
  removed: string[];
  origin?: string;
}
export interface StorageMap {
  get(key: string): Json | undefined;
  set(key: string, value: Json): void;
  delete(key: string): void;
}
export interface DocHandle {
  id: string;
  blocks(): Block[];
  block(id: string): Block | undefined;
  transact(fn: () => void): void;
  setText(block: string, text: string): void;
  ext(id: string): StorageMap & { entries(): Record<string, Json> };
  onDidChange(fn: (event: Change) => void): Disposable;
}
export type Mount<Props = Record<string, unknown>> = (el: HTMLElement, props: Props) => Disposable;
export function mountReact<Props extends object>(component: ComponentType<Props>): Mount<Props>;
export function mountLit<Props extends object>(tag: string): Mount<Props>;
export type NodeAPI<T> = {
  call<K extends keyof T>(
    name: K,
    ...args: T[K] extends (...args: infer A) => unknown ? A : never
  ): Promise<T[K] extends (...args: never[]) => infer R ? Awaited<R> : never>;
  onEvent(name: string, fn: (...args: Json[]) => void): Disposable;
  emit(name: string, ...args: Json[]): Promise<void>;
};
export interface PluginContext<Node = Record<string, (...args: Json[]) => Json>> {
  plugin: { id: string; version: string };
  log: Console;
  subscriptions: Disposable[];
  onDispose(fn: () => void): Disposable;
  assetUrl(path: string): string;
  createWorker(path: string): Worker;
  commands: {
    register(id: string, fn: (...args: Json[]) => unknown): Disposable;
    execute(id: string, ...args: Json[]): Promise<unknown>;
  };
  settings: {
    get(key: string, scope?: "user" | "workspace"): Json | undefined;
    onDidChange(
      key: string,
      fn: (value: Json | undefined) => void,
      scope?: "user" | "workspace",
    ): Disposable;
  };
  storage: {
    device: StorageMap;
    workspace: StorageMap;
    blobs: { get(key: string): Promise<Blob | undefined>; put(value: Blob): Promise<string> };
  };
  workspaces: {
    readonly current?: Workspace;
    list(): Workspace[];
    onDidOpen(fn: (ws: Workspace) => void): Disposable;
    onDidClose(fn: (ws: Workspace) => void): Disposable;
  };
  docs: {
    list(ws: Workspace): string[];
    get(ws: Workspace, id: string): Promise<DocHandle>;
    onDidChange(ws: Workspace, fn: (event: Change) => void): Disposable;
  };
  search: {
    query(ws: Workspace, text: string, options?: Record<string, Json>): Promise<unknown>;
    registerContentProvider(
      fn: (req: {
        workspace: string;
        docId: string;
        blockId: string;
        blobId?: string;
      }) => string | Promise<string>,
    ): Disposable;
  };
  ui: {
    slots: {
      register<Props = Record<string, unknown>>(slot: string, mount: Mount<Props>): Disposable;
    };
    notify(message: string): void;
    confirm(message: string): Promise<boolean>;
    input(label: string, initial?: string): Promise<string | null>;
    quickPick(options: string[]): Promise<string | undefined>;
    openPanel(title: string, mount: (el: HTMLElement) => Disposable): Disposable;
    injectStyle(css: string): Disposable;
    createSandbox(): Disposable & { frame: HTMLIFrameElement; port: MessagePort };
  };
  net: { fetch(url: string, init?: RequestInit): Promise<Response> };
  node?: NodeAPI<Node>;
  plugins: { exports<T>(id: string): T };
}
