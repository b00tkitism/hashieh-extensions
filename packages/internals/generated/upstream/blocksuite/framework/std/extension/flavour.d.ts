import type { ExtensionType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
/**
 * Create a flavour extension.
 *
 * @param flavour
 * The flavour of the block that the extension is for.
 *
 * @example
 * ```ts
 * import { FlavourExtension } from '@blocksuite/std';
 *
 * const MyFlavourExtension = FlavourExtension('my-flavour');
 * ```
 */
export declare function FlavourExtension(flavour: string): ExtensionType;
