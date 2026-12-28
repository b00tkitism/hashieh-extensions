import type { UIEventHandler } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/base";
export declare function bindKeymap(bindings: Record<string, UIEventHandler>): UIEventHandler;
export declare const formatInputTypeBindings: Record<string, string>;
export declare function bindInputTypeKeymap(bindings: Record<string, UIEventHandler>, inputTypeBindings: Record<string, string>): UIEventHandler;
export declare function androidBindKeymapPatch(bindings: Record<string, UIEventHandler>): UIEventHandler;
