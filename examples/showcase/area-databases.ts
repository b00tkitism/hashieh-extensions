import type { Database, DocHandle, NewDatabase } from "@hashieh-ext/api";

import {
  change,
  noteBlock,
  openPlayground,
  playground,
  show,
  wait,
  type Area,
} from "./common";
import { GALLERY, STARS, registerDatabaseParts, seen } from "./configure";

const needs = ["workspace.write", "storage"] as const;

const table: NewDatabase = {
  title: "Showcase table",
  columns: [
    { id: "points", name: "Points", type: "number" },
    { id: "done", name: "Done", type: "checkbox" },
  ],
  rows: [
    { title: "First", points: 1 },
    { title: "Second", points: 2 },
  ],
  views: [{ type: "table", name: "All" }],
};

function make(doc: DocHandle, props: NewDatabase = table): Database {
  const id = change(doc, () =>
    doc.insertBlock(noteBlock(doc), { flavour: "affine:database", props }),
  );
  return doc.database(id);
}

export const databases: Area = {
  id: "databases",
  title: "Databases",
  demos: [
    {
      id: "databases.read",
      title: "Read a database",
      sentence:
        "A plugin can read the columns, rows, cells and views of a database.",
      needs: [...needs],
      covers: [
        "Database.id",
        "Database.title",
        "Database.columns",
        "Database.rows",
        "Database.row",
        "Database.views",
        "Database.cell",
      ],
      async run({ ctx }) {
        const doc = await playground(ctx);
        const db = make(doc);
        const [first] = db.rows();
        const points = db.columns().find((c) => c.name === "Points");
        const value = first && points && db.cell(first.id, points.id);
        return `"${db.title}" (${db.id}) has ${db.columns().length} columns, ${db.rows().length} rows and ${db.views().length} view. "${db.row(first?.id ?? "")?.title}" has ${show(value)} point.`;
      },
    },
    {
      id: "databases.write",
      title: "Change a database",
      sentence:
        "A plugin can rename it, add, move and remove rows, columns and views, and fill cells.",
      needs: [...needs],
      covers: [
        "Database.setTitle",
        "Database.setCell",
        "Database.insertRow",
        "Database.moveRow",
        "Database.deleteRow",
        "Database.addColumn",
        "Database.updateColumn",
        "Database.deleteColumn",
        "Database.addView",
        "Database.deleteView",
        "Database.onDidChange",
      ],
      async run({ ctx, keep }) {
        const doc = await playground(ctx);
        const db = make(doc);
        let events = 0;
        keep(db.onDidChange(() => events++));
        const [first] = db.rows();
        const extra = change(doc, () => {
          db.setTitle("Showcase table, changed");
          return db.insertRow({ title: "Third" });
        });
        const column = change(doc, () =>
          db.addColumn({ name: "Note", type: "rich-text" }),
        );
        change(doc, () => {
          db.setCell(extra, column, "Added by the showcase");
          if (first) {
            db.moveRow(extra, first.id);
          }
          db.updateColumn(column, { name: "Comment" });
        });
        const view = change(doc, () =>
          db.addView({ type: "table", name: "Second view" }),
        );
        change(doc, () => {
          db.deleteView(view);
          db.deleteColumn(column);
          db.deleteRow(extra);
        });
        await wait(200);
        return `Changed "${db.title}" and put it back to ${db.rows().length} rows. Heard about ${events} change(s).`;
      },
    },
    {
      id: "databases.custom",
      title: "New kinds of column and view",
      sentence:
        "A plugin can add its own column type, such as star ratings, and its own way to show a database.",
      needs: [...needs],
      covers: [
        "ConfigureHost.registerDatabaseColumn",
        "ConfigureHost.registerDatabaseView",
        "DatabaseColumnSpec.type",
        "DatabaseColumnSpec.name",
        "DatabaseColumnSpec.icon",
        "DatabaseColumnSpec.defaultValue",
        "DatabaseColumnSpec.toText",
        "DatabaseColumnSpec.fromText",
        "DatabaseColumnSpec.mountCell",
        "DatabaseColumnSpec.mountEditor",
        "DatabaseCellProps.docId",
        "DatabaseCellProps.blockId",
        "DatabaseCellProps.rowId",
        "DatabaseCellProps.columnId",
        "DatabaseCellProps.value",
        "DatabaseCellProps.text",
        "DatabaseCellProps.readonly",
        "DatabaseCellProps.setValue",
        "DatabaseCellProps.close",
        "DatabaseViewSpec.type",
        "DatabaseViewSpec.name",
        "DatabaseViewSpec.icon",
        "DatabaseViewSpec.mount",
        "DatabaseViewProps.docId",
        "DatabaseViewProps.blockId",
        "DatabaseViewProps.viewId",
        "DatabaseViewProps.rows",
        "DatabaseViewProps.columns",
        "DatabaseViewProps.readonly",
        "DatabaseViewProps.transact",
        "DatabaseViewProps.openRow",
      ],
      async run(t) {
        void registerDatabaseParts;
        const doc = await openPlayground(t);
        make(doc, {
          title: "Stars",
          columns: [{ id: "rating", name: "Rating", type: STARS }],
          rows: [{ title: "Nice", rating: 3 }],
          views: [{ type: GALLERY }, { type: "table" }],
        });
        await wait(800);
        return `Inserted a database with a "Stars" column and a "Showcase gallery" view (${GALLERY}). ${seen.view} ${seen.cell}`;
      },
    },
  ],
};
