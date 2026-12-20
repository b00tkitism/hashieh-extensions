import { DatabaseSync } from "node:sqlite";
import type {} from "@affine-ext/api/node";
import type { Row } from "./database";
// One utility process can serve multiple independent AFFiNE windows.
const databases = new Map<number, DatabaseSync>();
globalThis.onPluginDisconnect?.((client) => {
  databases.get(client)?.close();
  databases.delete(client);
});
export function run(sql: string, params: (string | number)[] = []): Row[] {
  const client = globalThis.pluginClientId?.() ?? 0;
  let db = databases.get(client);
  if (!db) {
    db = new DatabaseSync(":memory:");
    databases.set(client, db);
  }
  const stmt = db.prepare(sql);
  return stmt.all(...params) as Row[];
}
