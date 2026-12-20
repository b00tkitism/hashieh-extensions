import { Container, type ServiceProvider } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { type ExtensionType, type Store, StoreSelectionExtension } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { Clipboard } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/clipboard/index";
import { CommandManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/command/index";
import { UIEventDispatcher } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import { DndController } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/extension/dnd/index";
import { ServiceManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/extension/service-manager";
import { GridManager, LayerManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/index";
import { GfxSelectionManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/selection";
import { SurfaceMiddlewareExtension } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/surface-middleware";
import { ViewManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/gfx/view/view-manager";
import { RangeManager } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/inline/index";
import { EditorHost } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/view/element/index";
import { ViewStore } from "@affine-ext/internals/generated/upstream/blocksuite/framework/std/view/view-store";
export interface BlockStdOptions {
    store: Store;
    extensions: ExtensionType[];
}
export declare const internalExtensions: (typeof ServiceManager | typeof RangeManager | typeof ViewStore | typeof GfxSelectionManager | typeof SurfaceMiddlewareExtension | typeof ViewManager | typeof LayerManager | typeof GridManager | typeof CommandManager | typeof UIEventDispatcher)[];
export declare class BlockStdScope {
    static internalExtensions: (typeof ServiceManager | typeof RangeManager | typeof ViewStore | typeof GfxSelectionManager | typeof SurfaceMiddlewareExtension | typeof ViewManager | typeof LayerManager | typeof GridManager | typeof CommandManager | typeof UIEventDispatcher)[];
    readonly container: Container;
    readonly store: Store;
    readonly provider: ServiceProvider;
    readonly userExtensions: ExtensionType[];
    private get _lifeCycleWatchers();
    private _host;
    get dnd(): DndController;
    get clipboard(): Clipboard;
    get workspace(): import("@affine-ext/internals/generated/upstream/blocksuite/framework/store/index").Workspace;
    get command(): CommandManager;
    get event(): UIEventDispatcher;
    get get(): <T>(identifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").GeneralServiceIdentifier<T>, options?: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ResolveOptions) => T;
    get getOptional(): <T>(identifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").GeneralServiceIdentifier<T>, options?: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ResolveOptions) => T | null;
    get host(): EditorHost;
    get range(): RangeManager;
    get selection(): StoreSelectionExtension;
    get view(): ViewStore;
    constructor(options: BlockStdOptions);
    getView(flavour: string): import("@affine-ext/internals/generated/upstream/blocksuite/framework/std/index").BlockViewType | null;
    mount(): void;
    render(): EditorHost;
    unmount(): void;
}
