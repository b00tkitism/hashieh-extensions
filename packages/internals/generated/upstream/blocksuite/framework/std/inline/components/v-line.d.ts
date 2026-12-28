import type { DeltaInsert } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { LitElement, type TemplateResult } from 'lit';
export declare class VLine extends LitElement {
    get inlineEditor(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/inline-editor").InlineEditor<{
        bold?: true | null | undefined;
        italic?: true | null | undefined;
        underline?: true | null | undefined;
        strike?: true | null | undefined;
        code?: true | null | undefined;
        link?: string | null | undefined;
    }>;
    get vElements(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/components/v-element").VElement<{
        bold?: true | null | undefined;
        italic?: true | null | undefined;
        underline?: true | null | undefined;
        strike?: true | null | undefined;
        code?: true | null | undefined;
        link?: string | null | undefined;
    }>[];
    get vTextContent(): string;
    get vTextLength(): number;
    get vTexts(): import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/components/v-text").VText[];
    createRenderRoot(): this;
    protected firstUpdated(): void;
    private readonly _onClick;
    getUpdateComplete(): Promise<boolean>;
    render(): TemplateResult | undefined;
    renderVElements(): TemplateResult<1>;
    accessor elements: [TemplateResult<1>, DeltaInsert][];
    accessor endOffset: number;
    accessor index: number;
    accessor startOffset: number;
}
declare global {
    interface HTMLElementTagNameMap {
        'v-line': VLine;
    }
}
