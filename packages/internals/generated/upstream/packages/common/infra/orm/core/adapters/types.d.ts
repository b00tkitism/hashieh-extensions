import type { Key, TableOptions } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/orm/core/types";
export interface TableAdapterOptions extends TableOptions {
    keyField: string;
}
type OrmPrimitiveValues = string | number | boolean | null;
type SimpleCondition = OrmPrimitiveValues | {
    not: OrmPrimitiveValues;
};
type WhereSimpleCondition = {
    field: string;
    value: SimpleCondition;
};
type WhereByKeyCondition = {
    byKey: Key;
};
export type WhereCondition = Array<WhereSimpleCondition> | WhereByKeyCondition;
export type Select = '*' | 'key' | string[];
export type InsertQuery = {
    data: any;
    select?: Select;
};
export type DeleteQuery = {
    where?: WhereCondition;
};
export type UpdateQuery = {
    where?: WhereCondition;
    data: any;
    select?: Select;
};
export type FindQuery = {
    where?: WhereCondition;
    select?: Select;
};
export type ObserveQuery = {
    where?: WhereCondition;
    select?: Select;
    callback: (data: any[]) => void;
};
export type Query = InsertQuery | DeleteQuery | UpdateQuery | FindQuery | ObserveQuery;
export interface TableAdapter {
    setup(opts: TableAdapterOptions): void;
    dispose(): void;
    toObject(record: any): Record<string, any>;
    insert(query: InsertQuery): any;
    update(query: UpdateQuery): any[];
    delete(query: DeleteQuery): void;
    find(query: FindQuery): any[];
    observe(query: ObserveQuery): () => void;
}
export interface DBAdapter {
    table(tableName: string): TableAdapter;
}
export {};
