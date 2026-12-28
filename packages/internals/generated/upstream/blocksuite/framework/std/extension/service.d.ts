import type { Container } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import { DisposableGroup } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/disposable/index";
import { Extension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { EventName, UIEventHandler } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
/**
 * @deprecated
 * BlockService is deprecated. You should reconsider where to put your feature.
 *
 * BlockService is a legacy extension that is used to provide services to the block.
 * In the previous version of BlockSuite, block service provides a way to extend the block.
 * However, in the new version, we recommend using the new extension system.
 */
export declare abstract class BlockService extends Extension {
    readonly std: BlockStdScope;
    readonly flavourProvider: {
        flavour: string;
    };
    static flavour: string;
    readonly disposables: DisposableGroup;
    readonly flavour: string;
    get collection(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").Workspace;
    get doc(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").Store;
    get host(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").EditorHost;
    get selectionManager(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").StoreSelectionExtension;
    get uiEventDispatcher(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/index").UIEventDispatcher;
    constructor(std: BlockStdScope, flavourProvider: {
        flavour: string;
    });
    static setup(di: Container): void;
    bindHotKey(keymap: Record<string, UIEventHandler>, options?: {
        global: boolean;
    }): void;
    dispose(): void;
    handleEvent(name: EventName, fn: UIEventHandler, options?: {
        global: boolean;
    }): void;
    mounted(): void;
    unmounted(): void;
}
