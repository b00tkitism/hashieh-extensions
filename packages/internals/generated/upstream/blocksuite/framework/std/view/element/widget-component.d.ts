import type { BlockModel, Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { LitElement } from 'lit';
import type { EventName, UIEventHandler } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { BlockService } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
import type { BlockComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/block-component";
declare const WidgetComponent_base: typeof LitElement & import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/utils/index").Constructor<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/lit/index").DisposableClass>;
export declare class WidgetComponent<Model extends BlockModel = BlockModel, B extends BlockComponent = BlockComponent, S extends BlockService = BlockService> extends WidgetComponent_base {
    handleEvent: (name: EventName, handler: UIEventHandler, options?: {
        global?: boolean;
    }) => void;
    get block(): B | null;
    get store(): Store;
    get flavour(): string;
    get host(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/lit-host").EditorHost;
    get model(): Model;
    get service(): S;
    get std(): BlockStdScope;
    get widgetId(): string;
    bindHotKey(keymap: Record<string, UIEventHandler>, options?: {
        global: boolean;
    }): void;
    connectedCallback(): void;
    disconnectedCallback(): void;
    render(): unknown;
    private accessor _store;
    private accessor _model;
    private accessor _service;
    private accessor _std;
}
export {};
