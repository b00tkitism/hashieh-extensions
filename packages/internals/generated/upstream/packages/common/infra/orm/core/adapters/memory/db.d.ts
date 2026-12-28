import type { DBAdapter } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/orm/core/adapters/types";
import { MemoryTableAdapter } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/orm/core/adapters/memory/table";
export declare class MemoryORMAdapter implements DBAdapter {
    table(tableName: string): MemoryTableAdapter;
}
