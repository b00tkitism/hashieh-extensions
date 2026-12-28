import { type BlockModel, Store, type StoreSelectionExtension } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { nothing, type TemplateResult } from 'lit';
import type { CommandManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/command/index";
import type { UIEventDispatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { RangeManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/index";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/std-scope";
import type { ViewStore } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/view-store";
import { ShadowlessElement } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/shadowless-element";
export declare const storeContext: {
    __context__: Store;
};
export declare const stdContext: {
    __context__: BlockStdScope;
};
declare const EditorHost_base: typeof ShadowlessElement & import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/utils/index").Constructor<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/lit/index").DisposableClass>;
export declare class EditorHost extends EditorHost_base {
    static styles: import("lit").CSSResult;
    private readonly _renderModel;
    renderChildren: (model: BlockModel, filter?: (model: BlockModel) => boolean) => TemplateResult;
    get command(): CommandManager;
    get event(): UIEventDispatcher;
    get range(): RangeManager;
    get selection(): StoreSelectionExtension;
    get view(): ViewStore;
    connectedCallback(): void;
    disconnectedCallback(): void;
    getUpdateComplete(): Promise<boolean>;
    render(): typeof nothing | TemplateResult;
    accessor store: Store;
    accessor std: BlockStdScope;
}
declare global {
    interface HTMLElementTagNameMap {
        'editor-host': EditorHost;
    }
}
export {};
