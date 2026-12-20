import type { Command } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/command/index";
import type { EventOptions, UIEventHandler } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { BlockService, LifeCycleWatcher } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import type { BlockStdScope } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
import type { BlockViewType } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/spec/type";
export declare const BlockServiceIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BlockService> & (<U extends BlockService = BlockService>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const BlockFlavourIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<{
    flavour: string;
}> & (<U extends {
    flavour: string;
} = {
    flavour: string;
}>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const CommandIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<Command> & (<U extends Command = Command>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const ConfigIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<Record<string, unknown>> & (<U extends Record<string, unknown> = Record<string, unknown>>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const BlockViewIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BlockViewType> & (<U extends BlockViewType = BlockViewType>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const WidgetViewIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<import("lit-html/static.js").StaticValue> & (<U extends import("lit-html/static.js").StaticValue = import("lit-html/static.js").StaticValue>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const LifeCycleWatcherIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<LifeCycleWatcher> & (<U extends LifeCycleWatcher = LifeCycleWatcher>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const StdIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<BlockStdScope> & (<U extends BlockStdScope = BlockStdScope>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare const KeymapIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<{
    getter: (std: BlockStdScope) => Record<string, UIEventHandler>;
    options?: EventOptions;
}> & (<U extends {
    getter: (std: BlockStdScope) => Record<string, UIEventHandler>;
    options?: EventOptions;
} = {
    getter: (std: BlockStdScope) => Record<string, UIEventHandler>;
    options?: EventOptions;
}>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
