import type { BaseTextAttributes, DeltaInsert } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { type TemplateResult } from 'lit';
export declare function renderElement<TextAttributes extends BaseTextAttributes>(delta: DeltaInsert<TextAttributes>, parseAttributes: (textAttributes?: TextAttributes) => TextAttributes | undefined, selected: boolean): TemplateResult<1>;
