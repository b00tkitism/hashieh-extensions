import { Component } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/components/component";
export declare class Scope<Props = {}> extends Component<Props> {
    readonly __injectable = true;
    get collection(): import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").Framework;
    get scope(): import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/types").FrameworkScopeStack;
    get get(): <T>(identifier: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").GeneralIdentifier<T>, options?: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").ResolveOptions) => T;
    get getAll(): <T>(identifier: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").GeneralIdentifier<T>, options?: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").ResolveOptions) => Map<string, T>;
    get getOptional(): <T>(identifier: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").GeneralIdentifier<T>, options?: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").ResolveOptions) => T | undefined;
    get createEntity(): <T extends import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/components/entity").Entity<any>, Props_1 extends (T extends Component<infer P> ? P : never)>(identifier: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").GeneralIdentifier<T>, ...[props]: Props_1 extends Record<string, never> ? [] : [Props_1]) => T;
    get createScope(): <T extends Scope<any>, Props_1 extends (T extends Component<infer P> ? P : never)>(root: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").GeneralIdentifier<T>, ...[props]: Props_1 extends Record<string, never> ? [] : [Props_1]) => T;
    get emitEvent(): <T>(event: import("@hashieh-ext/internals/generated/upstream/packages/common/infra/framework/core/index").FrameworkEvent<T>, payload: T) => void;
    dispose(): void;
}
