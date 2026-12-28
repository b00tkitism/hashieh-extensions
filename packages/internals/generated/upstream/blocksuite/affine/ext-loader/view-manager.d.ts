import type { ExtensionType } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/store/index";
import { ExtensionManager } from "@hashieh-ext/internals/generated/upstream/blocksuite/affine/ext-loader/manager";
import type { ViewScope } from "@hashieh-ext/internals/generated/upstream/blocksuite/affine/ext-loader/view-provider";
/**
 * Identifier for the ViewExtensionManager that can be used for dependency injection.
 */
export declare const ViewExtensionManagerIdentifier: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<ViewExtensionManager> & (<U extends ViewExtensionManager = ViewExtensionManager>(variant: import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
/**
 * A specialized extension manager for view-related extensions.
 * Extends the base ExtensionManager to provide view-specific functionality.
 *
 * This manager is responsible for handling view-related extensions and ensuring
 * proper dependency injection setup for view components.
 *
 * @example
 * ```ts
 * // Create a view extension manager with providers
 * const manager = new ViewExtensionManager([MyViewProvider]);
 *
 * // Configure provider options
 * manager.configure(MyViewProvider, { option1: 'value' });
 *
 * // Get view extensions for a specific scope
 * const pageExtensions = manager.get('page');
 * const edgelessExtensions = manager.get('edgeless');
 * ```
 */
export declare class ViewExtensionManager extends ExtensionManager<ViewScope> {
    /**
     * Retrieves view extensions and adds self-registration functionality.
     *
     * @param scope - The scope of extensions to retrieve
     * @returns An array of extensions including the self-registration extension
     */
    get(scope: ViewScope): ExtensionType[];
}
