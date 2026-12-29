export type DatabaseFilterRule = { columnId:string } & (
  | {operator:"empty"|"notEmpty"|"checked"|"unchecked"}
  | {operator:"is"|"isNot"|"contains"|"doesNotContain"|"startsWith"|"endsWith";value:string}
  | {operator:"equal"|"notEqual"|"greaterThan"|"lessThan"|"greaterOrEqual"|"lessOrEqual";value:number}
  | {operator:"before"|"after";value:number|{daysFromToday:number}}
  | {operator:"oneOf"|"notOneOf"|"containsAny"|"containsNone"|"containsAll"|"missingAny";value:string[]}
);
export interface DatabaseFilterGroup {
  mode:"all"|"any";
  conditions:(DatabaseFilterGroup|DatabaseFilterRule)[];
}

export interface DatabaseSortKey {
  columnId: string;
  direction: "asc" | "desc";
}

export type DatabaseDateGroup = "relative"|"day"|"weekSunday"|"weekMonday"|"month"|"year";
export interface DatabaseGrouping {
  columnId: string;
  interval?: DatabaseDateGroup;
  direction: "asc" | "desc";
  showEmpty: boolean;
  /** Base order before direction. Dynamic groups can have additional keys. */
  order: string[];
  /** Hidden groups shared with other readers. Collapse is local instead. */
  hidden: string[];
}
export type DatabaseStatistic =
  | "count-all" | "count-values" | "count-unique-values" | "count-empty"
  | "count-not-empty" | "percent-empty" | "percent-not-empty"
  | "sum" | "average" | "median" | "min" | "max" | "range";
export interface DatabaseLayoutColumn {
  id: string;
  visible: boolean;
  /** Table only. */
  width?: number;
  /** Table only. null means no calculation. */
  statistic?: DatabaseStatistic | null;
}
export interface DatabaseLayout {
  columns: DatabaseLayoutColumn[];
  /** Card header fields sit outside the list of visible card properties. */
  cardTitle?: string | null;
  cardIcon?: boolean;
}
export interface DatabaseLayoutChange {
  /** All column IDs, including hidden fields, exactly once. */
  order?: string[];
  columns?: (Partial<DatabaseLayoutColumn> & { id: string })[];
  cardTitle?: string | null;
  cardIcon?: boolean;
}

export interface SavedDatabaseView {
  id: string;
  name: string;
  type: string;
  /** Opaque. Read again if the host reports stale. */
  version: string;
  /** null for an unsupported sort. An empty list means no sort keys. */
  sort: DatabaseSortKey[] | null;
  /** null for an unsupported or incomplete native filter. */
  filter: DatabaseFilterGroup | null;
  /** null for an ungrouped table, undefined for unsupported grouping. */
  grouping?: DatabaseGrouping | null;
  /** null for an unsupported layout. */
  layout: DatabaseLayout | null;
}

type ViewDestination = {
  version: string;
  name?: string;
  /** Place directly before this tab or pass null for the end. */
  before?: string | null;
};

export type DatabaseViewChange = ViewDestination & {
  /** Replace the ordered sort keys. The underlying row order stays intact. */
  sort?: DatabaseSortKey[];
  /** Requires database-filters. Replace the whole filter or pass an empty group to clear it. */
  filter?: DatabaseFilterGroup;
  /** Check database-grouping. Pass null to ungroup a table. */
  grouping?: (Partial<DatabaseGrouping> & {columnId:string}) | null;
  /** Check database-layout. Only named settings are changed. */
  layout?: DatabaseLayoutChange;
};

/** Requires saved-database-views and notes.read. For sort, also check
 * database-sorting. Writes require workspace.write and a transaction. */
export interface SavedDatabaseViews {
  viewSettings(id: string): SavedDatabaseView;
  updateView(id: string, change: DatabaseViewChange): void;
  /** By default the new tab follows its source and keeps all settings. */
  copyView(id: string, options: ViewDestination): string;
}
