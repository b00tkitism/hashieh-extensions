/**
 *
 * **DocEngine**
 *
 * Manages one main Y.Doc and multiple shadow Y.Doc.
 *
 * Responsible for creating DocPeers for synchronization, following the main-first strategy.
 *
 * **DocPeer**
 *
 * Responsible for synchronizing a single Y.Doc data source with Y.Doc.
 *
 * Carries the main synchronization logic.
 *
 */
export * from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/doc/consts";
export * from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/doc/engine";
export * from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/doc/impl/index";
export * from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/doc/peer";
export * from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/sync/doc/source";
