import type {
  ConfigureHost,
  Disposable,
  DocHandle,
  Manifest,
  PluginContext,
} from "@affine-ext/api";

export interface TestRelease {
  manifest: Manifest;
  /** Supply a new instance for each editor or restart. */
  create(): {
    configure?(host: ConfigureHost): void;
    activate?(context: PluginContext): unknown;
  };
}
export interface TestEditor extends Disposable {
  readonly name: string;
  readonly context: PluginContext;
  readonly doc: DocHandle;
  readonly exports: unknown;
  /** Explicit approval of the fixture revision. Requires a reachable catalog. */
  install(release: TestRelease, options?: { corrupt?: boolean }): Promise<void>;
  /** Recreate the host while retaining this profile's storage and document. */
  restart(): Promise<void>;
  rollback(): Promise<void>;
  setOnline(value: boolean): void;
  setWritable(value: boolean): void;
}
export interface TestWorkspace extends Disposable {
  /** Each editor has its own IndexedDB, localStorage and Yjs document. */
  editor(name: string): Promise<TestEditor>;
  /** Deliver queued writes and resolve the online sync barriers. */
  sync(): Promise<void>;
}
/** Development only. Requires an installed checkout of the matching AFFiNE fork. */
export function createWorkspace(options: {
  checkout: string;
  paragraphs?: Record<string, string>;
}): Promise<TestWorkspace>;
