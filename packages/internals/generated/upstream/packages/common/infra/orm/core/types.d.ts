import type { TableSchemaBuilder } from "@hashieh-ext/internals/generated/upstream/packages/common/infra/orm/core/schema";
export interface Key {
    toString(): string;
}
export interface TableOptions {
    schema: TableSchemaBuilder;
}
