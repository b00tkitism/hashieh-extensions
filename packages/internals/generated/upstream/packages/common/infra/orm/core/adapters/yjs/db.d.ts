import type { Doc } from 'yjs';
import type { DBSchemaBuilder } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/orm/core/schema";
import type { DBAdapter, TableAdapter } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/orm/core/adapters/types";
export interface DocProvider {
    getDoc(guid: string): Doc;
}
export declare class YjsDBAdapter implements DBAdapter {
    private readonly provider;
    tables: Map<string, TableAdapter>;
    constructor(db: DBSchemaBuilder, provider: DocProvider);
    table(tableName: string): TableAdapter;
}
