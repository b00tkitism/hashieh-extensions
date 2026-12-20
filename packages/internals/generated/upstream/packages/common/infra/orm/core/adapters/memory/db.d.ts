import type { DBAdapter } from "@affine-ext/internals/generated/upstream/packages/common/infra/orm/core/adapters/types";
import { MemoryTableAdapter } from "@affine-ext/internals/generated/upstream/packages/common/infra/orm/core/adapters/memory/table";
export declare class MemoryORMAdapter implements DBAdapter {
    table(tableName: string): MemoryTableAdapter;
}
