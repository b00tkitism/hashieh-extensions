import type { Command } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/command/index";
import type { EventOptions, UIEventHandler } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { BlockService, LifeCycleWatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
import type { BlockViewType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/spec/type";
export declare const BlockServiceIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BlockService> & (<U extends BlockService = BlockService>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const BlockFlavourIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<{
    flavour: string;
}> & (<U extends {
    flavour: string;
} = {
    flavour: string;
}>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const CommandIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<Command> & (<U extends Command = Command>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const ConfigIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<Record<string, unknown>> & (<U extends Record<string, unknown> = Record<string, unknown>>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const BlockViewIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BlockViewType> & (<U extends BlockViewType = BlockViewType>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const WidgetViewIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<import("lit-html/static.js").StaticValue> & (<U extends import("lit-html/static.js").StaticValue = import("lit-html/static.js").StaticValue>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const LifeCycleWatcherIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<LifeCycleWatcher> & (<U extends LifeCycleWatcher = LifeCycleWatcher>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const StdIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BlockStdScope> & (<U extends BlockStdScope = BlockStdScope>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const KeymapIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<{
    getter: (std: BlockStdScope) => Record<string, UIEventHandler>;
    options?: EventOptions;
}> & (<U extends {
    getter: (std: BlockStdScope) => Record<string, UIEventHandler>;
    options?: EventOptions;
} = {
    getter: (std: BlockStdScope) => Record<string, UIEventHandler>;
    options?: EventOptions;
}>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
