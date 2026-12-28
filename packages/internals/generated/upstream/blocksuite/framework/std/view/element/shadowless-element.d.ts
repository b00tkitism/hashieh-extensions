import type { Constructor } from "@hashieh-ext/internals/generated/upstream/blocksuite/framework/global/utils/index";
import type { CSSResultGroup, CSSResultOrNative } from 'lit';
import { LitElement } from 'lit';
export declare class ShadowlessElement extends LitElement {
    static connectedCount: WeakMap<Constructor, WeakMap<Node, number>>;
    static onDisconnectedMap: WeakMap<Constructor, WeakMap<Node, (() => void) | null>>;
    protected static finalizeStyles(styles?: CSSResultGroup): CSSResultOrNative[];
    private getConnectedCount;
    private setConnectedCount;
    connectedCallback(): void;
    createRenderRoot(): this;
    disconnectedCallback(): void;
}
