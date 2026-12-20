import { tagMatches } from "./tags";

export type Row = Record<string, string | number | null>;
export type Engine = (sql: string, params?: (string | number)[]) => Promise<Row[]>;
export const schema = `CREATE TABLE IF NOT EXISTS blocks (
  doc TEXT NOT NULL, id TEXT NOT NULL, flavour TEXT NOT NULL, text TEXT,
  props TEXT, children TEXT, tags TEXT, PRIMARY KEY(doc,id))`;
// The readable "#tag" fallback is also available on stock AFFiNE blocks.
// Ignore URL fragments and the anchors in ((block#annotation)) references.
export function tags(text: string) {
  return [...new Set(Array.from(tagMatches(text), (m) => m[1]))];
}
export function readOnly(sql: string) {
  if (!/^\s*select\b/i.test(sql) || sql.includes(";"))
    throw Error("Use one SELECT statement without a semicolon");
  return `SELECT * FROM (${sql}\n) LIMIT 500`;
}
