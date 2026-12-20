import type { ServiceScope } from "@affine-ext/internals/generated/upstream/blocksuite/framework/global/di/types";
export declare function createScope(name: string, base?: ServiceScope): ServiceScope;
export declare function stringifyScope(scope: ServiceScope): string;
