import type {
  ConfigureHost,
  PluginContext,
  RecordFieldRename,
  RecordMigrationApply,
  RecordMigrationOptions,
  RecordMigrationPreview,
  RecordMigrationProgress,
  RecordMigrations,
  RecordType,
  WorkspaceInfo,
} from "@hashieh-ext/api";

declare const __RECORD_UPGRADE_VERSION__: 1 | 2;
const schemaVersion =
  typeof __RECORD_UPGRADE_VERSION__ === "undefined"
    ? 1
    : __RECORD_UPGRADE_VERSION__;
const type = "archiveStep";
const id = "c192f938-1935-4e98-b222-9b6f9da44928";
const sample = "Original · نسخه اولیه";
const schema: RecordType = {
  type,
  version: schemaVersion,
  fields: [
    {
      key: schemaVersion === 1 ? "before" : "after",
      kind: "text",
      required: true,
      unique: true,
    },
    ...(schemaVersion === 1 ? [] : [{ key: "added", kind: "number" as const }]),
  ],
};

export function configureRecordMigrations(host: ConfigureHost) {
  host.registerRecordType?.(schema);
}

export function recordMigrationsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: RecordMigrations = ctx.records;
  let active: RecordMigrationPreview | undefined;
  const read = async () => {
    try {
      const row = await ctx.records.get(workspace(), { type, id });
      return { id: row.id, version: row.schemaVersion, values: row.values };
    } catch (error) {
      return (error as { code?: string }).code ?? "error";
    }
  };
  return {
    async seedRecordMigration() {
      if (
        !ctx.env.supports("record-migrations") ||
        !ctx.permissions.has("records.manage") ||
        !ctx.permissions.has("records.read") ||
        !ctx.permissions.has("records.write")
      )
        throw new Error("Missing record migration feature or permissions");
      if (schemaVersion === 1) {
        try {
          await ctx.records.prepare(workspace(), type);
        } catch (error) {
          if ((error as { code?: string }).code !== "version") throw error;
        }
        if ((await read()) === "not_found") {
          const created = await ctx.records.create(workspace(), {
            type,
            id,
            values: { before: sample },
          });
          if (created.status !== "ok")
            throw new Error("Cannot seed the source schema");
        }
      }
      return { schemaVersion, id, value: sample, state: await read() };
    },
    readRecordMigration: read,
    async previewRecordMigration() {
      const options: RecordMigrationOptions = {
        direction: schemaVersion === 2 ? "upgrade" : "rollback",
        fromVersion: schemaVersion === 2 ? 1 : 2,
        renames: [
          schemaVersion === 2
            ? { from: "before", to: "after" }
            : { from: "after", to: "before" },
        ],
        signal: new AbortController().signal,
      };
      active = await api.previewMigration(workspace(), type, options);
      const rename = ({ from, to }: RecordFieldRename) => ({ from, to });
      return {
        type: active.type,
        fromVersion: active.fromVersion,
        toVersion: active.toVersion,
        direction: active.direction,
        optional: active.optional,
        renames: active.renames.map(rename),
        completed: active.completed,
        total: active.total,
      };
    },
    async applyRecordMigration(interrupt: boolean) {
      if (!active) throw new Error("Missing migration preview");
      const controller = new AbortController();
      const steps: RecordMigrationProgress[] = [];
      const options: RecordMigrationApply = {
        signal: controller.signal,
        onProgress: ({ completed, total }) => {
          steps.push({ completed, total });
          if (interrupt) controller.abort();
        },
      };
      try {
        return { result: await active.apply(options), steps };
      } catch (error) {
        if (!controller.signal.aborted) throw error;
        return { result: "interrupted", steps };
      } finally {
        active.dispose();
        active = undefined;
      }
    },
    closeRecordMigration() {
      if (active) active.dispose();
      active = undefined;
    },
  };
}
