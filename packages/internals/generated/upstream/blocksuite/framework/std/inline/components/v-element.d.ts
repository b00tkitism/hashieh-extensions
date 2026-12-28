import { DisposableGroup } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/disposable/index";
import type { BaseTextAttributes, DeltaInsert } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { LitElement } from 'lit';
import type { InlineEditor } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor";
declare const VElement_base: typeof LitElement;
export declare class VElement<T extends BaseTextAttributes = BaseTextAttributes> extends VElement_base {
    readonly disposables: DisposableGroup;
    readonly selected: import("@preact/signals-core").Signal<boolean>;
    connectedCallback(): void;
    createRenderRoot(): this;
    getUpdateComplete(): Promise<boolean>;
    render(): import("lit-html").TemplateResult<1>;
    accessor delta: DeltaInsert<T>;
    accessor endOffset: number;
    accessor inlineEditor: InlineEditor;
    accessor lineIndex: number;
    accessor startOffset: number;
}
declare global {
    interface HTMLElementTagNameMap {
        'v-element': VElement;
    }
}
export {};
