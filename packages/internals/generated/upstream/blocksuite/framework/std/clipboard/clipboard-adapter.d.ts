import { type ServiceProvider } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index";
import type { BaseAdapter, ExtensionType, Transformer } from "@affine-ext/internals/generated/upstream/blocksuite/framework/store/index";
type AdapterConstructor = new (job: Transformer, provider: ServiceProvider) => BaseAdapter;
export interface ClipboardAdapterConfig {
    mimeType: string;
    priority: number;
    adapter: AdapterConstructor;
}
export declare const ClipboardAdapterConfigIdentifier: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<ClipboardAdapterConfig> & (<U extends ClipboardAdapterConfig = ClipboardAdapterConfig>(variant: import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceVariant) => import("@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/index").ServiceIdentifier<U>);
export declare function ClipboardAdapterConfigExtension(config: ClipboardAdapterConfig): ExtensionType;
export {};
