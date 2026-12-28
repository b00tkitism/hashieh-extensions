import type { InlineRange, TextPoint } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/inline/types";
/**
 * A token is a run of several characters that is shown as one object. Its
 * renderer keeps the text in a hidden `v-text` in an element with
 * `data-v-token`. The caret cannot be in there, and an edit deletes the token
 * as a whole.
 */
export declare const isInToken: (text: Text) => boolean;
/** Whether this is an element around a token, where the caret can end up. */
export declare const isBesideToken: (node: Node) => boolean;
/**
 * The browser can put an end of a selection on an element beside a token, or in
 * the token. Get the same place in the text before or after the token.
 */
export declare function textPointBesideToken(node: Node, offset: number): TextPoint | null;
/** Extend a range that is going to be deleted over the tokens in it. */
export declare function growOverTokens(rootElement: HTMLElement, { index, length }: InlineRange): InlineRange;
