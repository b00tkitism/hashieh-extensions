import type { ExtensionType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import type { BlockViewType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/spec/type";
/**
 * Create a block view extension.
 *
 * @param flavour The flavour of the block that the view is for.
 * @param view Lit literal template for the view. Example: `my-list-block`
 *
 * The view is a lit template that is used to render the block.
 *
 * @example
 * ```ts
 * import { BlockViewExtension } from '@blocksuite/std';
 *
 * const MyListBlockViewExtension = BlockViewExtension(
 *   'affine:list',
 *   literal`my-list-block`
 * );
 * ```
 */
export declare function BlockViewExtension(flavour: string, view: BlockViewType): ExtensionType;
