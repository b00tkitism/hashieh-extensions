import SQLiteESMFactory from "@journeyapps/wa-sqlite/dist/wa-sqlite.mjs";
import * as SQLite from "@journeyapps/wa-sqlite";
import type { Row } from "./database";
let engine: SQLiteAPI, db: number;
async function run({ seq, sql, params, wasm }: MessageEvent["data"]) {
  try {
    if (!engine) {
      engine = SQLite.Factory(await SQLiteESMFactory({ locateFile: () => wasm }));
      db = await engine.open_v2(":memory:");
    }
    const rows: Row[] = [];
    for await (const stmt of engine.statements(db, sql)) {
      engine.bind_collection(stmt, params);
      const names = engine.column_names(stmt);
      while ((await engine.step(stmt)) === SQLite.SQLITE_ROW) {
        const row = engine.row(stmt);
        rows.push(Object.fromEntries(names.map((key, i) => [key, row[i]])) as Row);
      }
    }
    self.postMessage({ seq, rows });
  } catch (err) {
    self.postMessage({ seq, error: String(err) });
  }
}
let queue = Promise.resolve();
self.onmessage = (e) => {
  queue = queue.then(() => run(e.data));
};
