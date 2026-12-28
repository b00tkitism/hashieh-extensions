import type { FrameworkProvider } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/provider";
export declare class Component<Props = {}> {
    readonly framework: FrameworkProvider;
    readonly props: Props;
    protected readonly disposables: (() => void)[];
    get eventBus(): import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/event").EventBus;
    constructor();
    dispose(): void;
    [Symbol.dispose](): void;
}
