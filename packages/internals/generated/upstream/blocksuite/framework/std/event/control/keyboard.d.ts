import { type UIEventHandler } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/base";
import type { EventOptions, UIEventDispatcher } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/std/event/dispatcher";
export declare class KeyboardControl {
    private readonly _dispatcher;
    private readonly _down;
    private readonly _shouldTrigger;
    private readonly _up;
    private composition;
    private readonly _press;
    constructor(_dispatcher: UIEventDispatcher);
    private _createContext;
    bindHotkey(keymap: Record<string, UIEventHandler>, options?: EventOptions): () => void;
    listen(): void;
}
