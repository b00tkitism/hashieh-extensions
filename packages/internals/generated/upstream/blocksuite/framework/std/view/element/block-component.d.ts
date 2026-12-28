import { type BlockModel, type BlockViewType, Store } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { type TemplateResult } from 'lit';
import type { EventName, UIEventHandler } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/index";
import type { BlockService } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/extension/index";
import type { BlockStdScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/scope/index";
import { blockComponentSymbol } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/consts";
import { ShadowlessElement } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/shadowless-element";
import type { WidgetComponent } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/widget-component";
declare const BlockComponent_base: typeof ShadowlessElement & import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/utils/index").Constructor<import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/lit/index").DisposableClass>;
export declare class BlockComponent<Model extends BlockModel = BlockModel, Service extends BlockService = BlockService, WidgetName extends string = string> extends BlockComponent_base {
    accessor std: BlockStdScope;
    selected$: import("@preact/signals-core").ReadonlySignal<boolean>;
    [blockComponentSymbol]: boolean;
    handleEvent: (name: EventName, handler: UIEventHandler, options?: {
        global?: boolean;
        flavour?: boolean;
    }) => void;
    get blockId(): string;
    get childBlocks(): BlockComponent<BlockModel<object>, BlockService, string>[];
    get flavour(): string;
    get host(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/view/element/lit-host").EditorHost;
    get isVersionMismatch(): boolean;
    get model(): Model;
    get parentComponent(): BlockComponent | null;
    get renderChildren(): (model: BlockModel, filter?: (model: BlockModel) => boolean) => TemplateResult;
    get rootComponent(): BlockComponent | null;
    get selection(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index").StoreSelectionExtension;
    get service(): Service;
    get topContenteditableElement(): BlockComponent | null;
    get widgetComponents(): Partial<Record<WidgetName, WidgetComponent>>;
    private _renderMismatchBlock;
    private _renderViewType;
    addRenderer(renderer: (content: unknown) => unknown): void;
    bindHotKey(keymap: Record<string, UIEventHandler>, options?: {
        global?: boolean;
        flavour?: boolean;
    }): () => void;
    connectedCallback(): void;
    protected getUpdateComplete(): Promise<boolean>;
    render(): unknown;
    renderBlock(): unknown;
    /**
     * Render a warning message when the block version is mismatched.
     * @param expectedVersion If the schema is not found, the expected version is -1.
     *        Which means the block is not supported in the current editor.
     * @param actualVersion The version of the block's crdt data.
     */
    renderVersionMismatch(expectedVersion: number, actualVersion: number): TemplateResult;
    private accessor _model;
    protected accessor _renderers: Array<(content: unknown) => unknown>;
    private accessor _service;
    accessor store: Store;
    accessor viewType: BlockViewType;
    accessor widgets: Record<WidgetName, TemplateResult>;
}
export {};
