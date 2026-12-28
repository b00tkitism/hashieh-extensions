import type {
  LocalCollectionOptions,
  ObservableStorage,
  PluginModule,
} from "@hashieh-ext/api";

import {
  playground,
  show,
  track,
  wait,
  workspace,
  type Area,
} from "./common";

/** Settings of an older `settingsVersion` of the showcase are converted here. */
export const migrateSettings: NonNullable<PluginModule["migrateSettings"]> = (
  values,
  previousSettingsVersion,
) =>
  typeof values.greeting === "number"
    ? { ...values, greeting: `${values.greeting} (from format ${previousSettingsVersion})` }
    : values;

const options: LocalCollectionOptions = {
  version: 2,
  history: 3,
  migrate: (_key, value) => value,
};

function exercise(store: ObservableStorage, events: string[]) {
  const watch = store.onDidChange((keys) => events.push(...keys));
  store.transact(() => {
    store.set("demo", "kept");
    store.set("demo-extra", 1);
  });
  store.delete("demo-extra");
  const found = `${show(store.get("demo"))}, ${Object.keys(store.entries()).length} entries, writable ${store.canWrite}`;
  return { watch, found };
}

export const storage: Area = {
  id: "storage",
  title: "Storage and settings",
  demos: [
    {
      id: "storage.synced",
      title: "Remember things",
      sentence:
        "A plugin can keep small notes for this device, for you on all devices, or for everyone in the workspace.",
      needs: ["storage"],
      covers: [
        "PluginContext.storage",
        "PluginStorage.device",
        "PluginStorage.user",
        "PluginStorage.workspace",
        "ObservableStorage.entries",
        "ObservableStorage.canWrite",
        "ObservableStorage.onDidChangeWritable",
        "ObservableStorage.transact",
        "ObservableStorage.onDidChange",
        "ObservableStorage.clear",
      ],
      async run({ ctx, say, keep }) {
        const events: string[] = [];
        const { device, user, workspace: shared } = ctx.storage;
        for (const [name, store] of [
          ["This device", device],
          ["You", user],
          ["Workspace", shared],
        ] as const) {
          if (!store.canWrite) {
            say(`${name}: cannot be written here.`);
            continue;
          }
          const { watch, found } = exercise(store, events);
          keep(watch);
          say(`${name}: ${found}.`);
        }
        const spareStore = device.entries();
        device.clear();
        for (const [key, value] of Object.entries(spareStore)) {
          device.set(key, value);
        }
        // Told when writing stops or starts working, so that a button can follow.
        if (ctx.env.supports("storage-writable")) {
          keep(
            shared.onDidChangeWritable((writable) =>
              ctx.ui.notify(
                writable
                  ? "The workspace notes can be written again."
                  : "The workspace notes are read only now.",
              ),
            ),
          );
          say(
            "To hear about it, turn off its permission to change notes in Settings.",
          );
        }
        await wait(100);
        return `Heard about ${events.length} change(s). Also emptied and refilled this device's notes.`;
      },
    },
    {
      id: "storage.settings",
      title: "Offer settings",
      sentence:
        "A plugin can have settings you change in Settings, and keeps old ones working after an update.",
      needs: ["storage"],
      covers: [
        "PluginContext.settings",
        "Settings.get",
        "Settings.set",
        "Settings.onDidChange",
        "PluginModule.migrateSettings",
        "contributes settings",
      ],
      async run({ ctx, keep }) {
        const heard: unknown[] = [];
        keep(ctx.settings.onDidChange("greeting", (v) => heard.push(v), "user"));
        ctx.settings.set("greeting", "Hello", "user");
        await wait(100);
        const value = ctx.settings.get("greeting", "user");
        const old = migrateSettings({ greeting: 5 }, 1);
        return `The greeting is "${show(value)}" (change it in Settings > Plugins). An old number would become "${show(old.greeting)}".`;
      },
    },
    {
      id: "storage.secrets",
      title: "Keep a password or key safe",
      sentence:
        "A plugin can keep secrets apart from notes, encrypted by this device where possible.",
      needs: ["storage"],
      covers: [
        "PluginContext.secrets",
        "Secrets.protection",
        "Secrets.pin",
        "Secrets.onDidChange",
        "AccountSecrets.set",
        "AccountSecrets.get",
        "AccountSecrets.keys",
        "AccountSecrets.delete",
      ],
      async run({ ctx, keep }) {
        const mine = ctx.secrets.pin();
        keep(ctx.secrets.onDidChange(() => ctx.log.info("Secrets changed")));
        track(ctx, "secrets", "showcase-key");
        await mine.set("showcase-key", "not a real key");
        const back = await mine.get("showcase-key");
        const names = await mine.keys();
        await mine.delete("showcase-key");
        return `Saved a pretend key, read it back (${back ? "yes" : "no"}), listed ${show(names)} and deleted it. Protected by: ${ctx.secrets.protection}.`;
      },
    },
    {
      id: "storage.local",
      title: "A local database",
      sentence:
        "A plugin can keep many records on this device, with history, and save unsaved work safely.",
      needs: ["storage"],
      covers: [
        "PluginStorage.local",
        "LocalStorage.open",
        "LocalStorage.writer",
        "LocalStorage.collections",
        "LocalStorage.drop",
        "LocalStorage.estimate",
        "LocalStorage.persist",
        "LocalStorage.persisted",
        "LocalCollection.commit",
        "LocalCollection.get",
        "LocalCollection.keys",
        "LocalCollection.entries",
        "LocalCollection.history",
        "LocalCollection.onDidChange",
        "LocalWriter.commit",
        "LocalWriter.close",
        "LocalCollectionOptions.version",
        "LocalCollectionOptions.history",
        "LocalCollectionOptions.migrate",
      ],
      async run({ ctx, keep }) {
        const local = ctx.storage.local;
        const names = ["showcase-demo", "showcase-writer"] as const;
        names.forEach((name) => track(ctx, "local", name));
        const box = await local.open(names[0], options);
        keep(box.onDidChange(() => ctx.log.info("Records changed")));
        await box.commit([{ key: "a", value: "one" }]);
        await box.commit([{ key: "a", value: "two" }]);
        const now = await box.get("a");
        const older = await box.history("a");
        const keys = await box.keys();
        const all = await box.entries({ prefix: "a" });
        const writer = keep(local.writer(names[1], () => undefined, options));
        await writer.commit([{ key: "b", value: "saved" }]);
        await writer.close();
        const kept = (await local.persisted()) || (await local.persist());
        const room = await local.estimate();
        const list = await local.collections();
        await local.drop(names[1]);
        return `"a" is "${show(now?.value)}" with ${older.length} earlier version(s), keys ${show(keys)}, ${all.length} entry. Collections: ${show(list.map((c) => c.name))}. The browser keeps it: ${kept ? "yes" : "may delete it"}; used ${Math.round((room.usage ?? 0) / 1e6)} MB.`;
      },
    },
    {
      id: "storage.files",
      title: "Keep files with the workspace",
      sentence:
        "A plugin can store files such as pictures, follow their upload and let go of them.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginStorage.blobs",
        "Blobs.put",
        "Blobs.get",
        "Blobs.retain",
        "Blobs.release",
        "Blobs.list",
        "Blobs.listLocal",
        "Blobs.watch",
        "Blobs.retry",
      ],
      async run({ ctx, say, keep }) {
        const doc = await playground(ctx);
        workspace(ctx);
        const { blobs } = ctx.storage;
        const block = doc.blocks()[0];
        const key = await blobs.put(new Blob(["showcase file"]), {
          ref: "workspace",
        });
        keep(blobs.watch(key, (state) => ctx.log.info(state.uploading)));
        const back = await blobs.get(key);
        say(`Stored a file and read it back: "${await back?.text()}".`);
        if (block) {
          blobs.retain(key, { doc: doc.id, block: block.id });
          blobs.release(key, { doc: doc.id, block: block.id });
        }
        const held = await blobs.list();
        const here = await blobs.listLocal();
        blobs.release(key, "workspace");
        say(`${held.length} held by this plugin, ${here.length} on this device.`);
        await blobs.retry(key);
        return "Asked to upload it again if needed, then let it go.";
      },
    },
    {
      id: "storage.assets",
      title: "Ship files with the plugin",
      sentence: "A plugin can bring its own files and read them.",
      covers: ["Assets.assetUrl", "Assets.readAsset"],
      async run({ ctx }) {
        const file = await ctx.readAsset("assets/hello.txt");
        const url = ctx.assetUrl("assets/hello.txt");
        return `The bundled file says "${(await file.text()).trim()}" (address begins ${url.slice(0, 20)}).`;
      },
    },
  ],
};
