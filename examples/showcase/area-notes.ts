import type { PluginContext } from "@hashieh-ext/api";

import {
  ensurePlayground,
  playground,
  show,
  track,
  wait,
  workspace,
  type Area,
} from "./common";

const note = async (ctx: PluginContext) => ({
  ws: workspace(ctx),
  id: await ensurePlayground(ctx),
});

/** A spare note for demos that move or copy a whole note. */
async function spare(ctx: PluginContext, title: string) {
  const ws = workspace(ctx);
  const id = await ctx.docs.create(ws, { title });
  track(ctx, "docs", id);
  return { ws, id };
}

export const notes: Area = {
  id: "notes",
  title: "Notes",
  demos: [
    {
      id: "notes.list",
      title: "Look through your notes",
      sentence:
        "A plugin can list notes, read their titles and details, and see which note is open.",
      needs: ["workspace.write", "storage"],
      covers: [
        "DocMetadata.list",
        "DocMetadata.title",
        "DocMetadata.meta",
        "Docs.current",
        "Docs.onDidChangeActive",
        "DocHandle.id",
      ],
      async run({ ctx, say, keep }) {
        const { ws, id } = await note(ctx);
        keep(ctx.docs.onDidChangeActive(() => ctx.log.info("Other note open")));
        const all = ctx.docs.list(ws);
        say(`${all.length} notes in this workspace.`);
        const [meta] = ctx.docs.meta(ws, [id]);
        say(
          `The playground is called "${ctx.docs.title(ws, id)}", it is a ${meta?.mode} and ${meta?.favorite ? "" : "not "}a favourite.`,
        );
        const open = await ctx.docs.current();
        return open
          ? `Open right now: "${ctx.docs.title(ws, open.id)}".`
          : "No note is open next to this page.";
      },
    },
    {
      id: "notes.open",
      title: "Open a note and link to it",
      sentence:
        "A plugin can open a note beside what you see and make a link that leads to it.",
      needs: ["workspace.write", "storage"],
      covers: ["Docs.open", "DocLinks.link", "DocLinks.parseLink"],
      async run({ ctx }) {
        const { ws, id } = await note(ctx);
        const link = ctx.docs.link(ws, { doc: id, mode: "page" });
        ctx.docs.open(ws, id, { at: "beside" });
        const back = ctx.docs.parseLink(link);
        return `Opened it. Link: ${link}. Reading the link back gives the same note: ${back?.doc === id ? "yes" : "no"}.`;
      },
    },
    {
      id: "notes.details",
      title: "Change a note's details",
      sentence:
        "A plugin can change a note's title, mark it as a favourite or make it a template.",
      needs: ["workspace.write", "storage"],
      covers: ["DocMetadata.updateMeta"],
      async run({ ctx }) {
        const { ws, id } = await note(ctx);
        await ctx.docs.updateMeta(ws, id, { favorite: true });
        const [meta] = ctx.docs.meta(ws, [id]);
        await ctx.docs.updateMeta(ws, id, { favorite: false });
        return `The playground became a favourite (${meta?.favorite ? "yes" : "no"}) and was put back.`;
      },
    },
    {
      id: "notes.copy",
      title: "Copy, delete and bring back a note",
      sentence:
        "A plugin can duplicate a note, move it to the trash and restore it. This uses a spare note.",
      needs: ["workspace.write", "storage"],
      covers: [
        "DocLifecycle.duplicate",
        "DocLifecycle.trash",
        "DocLifecycle.restore",
      ],
      async run({ ctx }) {
        const { ws, id } = await spare(ctx, "Showcase spare note");
        const copy = await ctx.docs.duplicate(ws, id);
        track(ctx, "docs", copy);
        await ctx.docs.trash(ws, copy);
        await ctx.docs.restore(ws, copy);
        await ctx.docs.trash(ws, copy);
        await ctx.docs.trash(ws, id);
        return "Copied a note, trashed the copy, restored it, and put both in the trash.";
      },
    },
    {
      id: "notes.edit",
      title: "Change a note without opening it",
      sentence:
        "A plugin can edit a note in the background and offer to undo exactly that change.",
      needs: ["workspace.write", "storage"],
      covers: [
        "DocEdits.edit",
        "NoteEdit.changed",
        "NoteEdit.undo",
        "DocReads.get",
        "DocContent.ready",
      ],
      async run({ ctx }) {
        const { ws, id } = await note(ctx);
        await playground(ctx);
        const edit = await ctx.docs.edit(ws, id, (doc) => {
          const body = doc.blocks().find((b) => b.flavour === "affine:note");
          if (body) {
            doc.insertBlock(body.id, {
              flavour: "affine:paragraph",
              text: "Added in the background, then undone.",
            });
          }
        });
        const changed = edit.changed;
        await edit.undo();
        const doc = await ctx.docs.get(ws, id);
        return `Changed: ${changed ? "yes" : "no"}, then undone. Note loaded: ${doc.ready ? "yes" : "no"}.`;
      },
    },
    {
      id: "notes.read-all",
      title: "Read many notes quickly",
      sentence:
        "A plugin can read the text of many notes at once and see which changed since last time.",
      needs: ["workspace.write", "storage"],
      covers: [
        "DocReads.scan",
        "DocReads.versions",
        "DocReads.readBlocks",
      ],
      async run({ ctx, say }) {
        const { ws, id } = await note(ctx);
        let read = 0;
        for await (const result of ctx.docs.scan(ws, { ids: [id] })) {
          if (result.status === "ready") {
            say(`Read the playground: ${result.blocks.length} blocks.`);
            read++;
          }
        }
        const versions = await ctx.docs.versions(ws);
        const blocks = await ctx.docs.readBlocks(ws, id);
        return `${read} note scanned, ${Object.keys(versions).length} version marks, ${blocks?.length ?? 0} blocks read directly.`;
      },
    },
    {
      id: "notes.watch",
      title: "Notice changes and your rights",
      sentence:
        "A plugin hears when any note changes and knows whether you may edit it.",
      needs: ["workspace.write", "storage"],
      covers: [
        "DocsChanges.onDidChange",
        "DocAccess.access",
        "DocAccess.canRead",
        "DocWriteAccess.canWrite",
        "DocWriteAccess.onDidChangeWritable",
      ],
      async run({ ctx, say, keep }) {
        const { ws, id } = await note(ctx);
        keep(ctx.docs.onDidChange(ws, (change) => ctx.log.info(change.kind)));
        const rights = await ctx.docs.access(ws, id);
        say(`You may read: ${rights.read}. You may write: ${rights.write}.`);
        const doc = await playground(ctx);
        keep(doc.onDidChangeWritable(() => ctx.log.info("Rights changed")));
        return `Readable: ${(await ctx.docs.canRead(ws, id)) ? "yes" : "no"}, editable now: ${doc.canWrite ? "yes" : "no"}.`;
      },
    },
    {
      id: "notes.convert",
      title: "Export and import",
      sentence:
        "A plugin can turn a note into Markdown and turn Markdown back into a new note.",
      needs: ["workspace.write", "storage"],
      covers: ["DocConversion.export", "DocConversion.import"],
      async run({ ctx }) {
        const { ws, id } = await note(ctx);
        const out = await ctx.docs.export(ws, id, { format: "markdown" });
        const text = await out.data.text();
        const made = await ctx.docs.import(ws, text, {
          format: "markdown",
          title: "Showcase import",
        });
        track(ctx, "docs", made.docId);
        return `Exported ${text.length} characters of Markdown and imported them as a new note with ${made.blockIds.length} blocks.`;
      },
    },
    {
      id: "notes.references",
      title: "Find links between notes",
      sentence: "A plugin can see which notes link to which.",
      needs: ["workspace.write", "storage"],
      covers: ["DocReferences.references"],
      async run({ ctx }) {
        const { ws, id } = await note(ctx);
        const page = await ctx.docs.references(ws, { from: id, limit: 20 });
        return `The playground links to ${page.items.length} other place(s)${page.complete ? "" : " (still indexing)"}.`;
      },
    },
    {
      id: "notes.delivery",
      title: "Know when a change is saved",
      sentence:
        "A plugin can follow its own change until it is saved on this device and on the server.",
      needs: ["workspace.write", "storage"],
      covers: [
        "WatchesDelivery.watchDelivery",
        "WatchesDelivery.whenSynced",
        "DocDelivery.watchSync",
      ],
      async run({ ctx, say, keep, signal }) {
        const doc = await playground(ctx);
        keep(doc.watchDelivery((state) => ctx.log.info(state.status)));
        keep(doc.watchSync((state) => ctx.log.info(state.synced)));
        await doc.whenSynced({
          stage: "local",
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        });
        say("The note is saved on this device.");
        await wait(100);
      },
    },
    {
      id: "notes.tags",
      title: "Make and manage tags",
      sentence: "A plugin can create, rename and remove tags, and hears about them.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.tags",
        "Tags.create",
        "Tags.list",
        "Tags.update",
        "Tags.remove",
        "Tags.onDidChange",
      ],
      async run({ ctx, keep }) {
        const { ws, id } = await note(ctx);
        keep(ctx.tags.onDidChange(ws, () => ctx.log.info("Tags changed")));
        const tag = await ctx.tags.create(ws, {
          name: "showcase",
          color: "blue",
        });
        track(ctx, "tags", tag);
        await ctx.tags.update(ws, tag, { name: "showcase demo" });
        await ctx.docs.updateMeta(ws, id, { tags: { add: [tag] } });
        const names = (await ctx.tags.list(ws)).map((t) => t.name);
        const spareTag = await ctx.tags.create(ws, { name: "showcase spare" });
        await ctx.tags.remove(ws, spareTag);
        return `Made the tag "showcase demo" and put it on the playground. Tags now: ${show(names)}.`;
      },
    },
    {
      id: "notes.properties",
      title: "Add fields to notes",
      sentence:
        "A plugin can add its own fields, such as a number or a date, that every note can carry.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.properties",
        "Properties.create",
        "Properties.list",
        "Properties.update",
        "Properties.remove",
        "Properties.onDidChange",
      ],
      async run({ ctx, keep }) {
        const { ws, id } = await note(ctx);
        keep(ctx.properties.onDidChange(ws, () => ctx.log.info("Fields")));
        const field = await ctx.properties.create(ws, {
          name: "Showcase score",
          type: "number",
        });
        track(ctx, "properties", field);
        await ctx.properties.update(ws, field, { show: "hide-when-empty" });
        await ctx.docs.updateMeta(ws, id, { properties: { [field]: 7 } });
        const count = (await ctx.properties.list(ws)).length;
        const extra = await ctx.properties.create(ws, {
          name: "Showcase spare",
          type: "text",
        });
        await ctx.properties.remove(ws, extra);
        return `Added the field "Showcase score" (${count} fields now) and set it to 7 on the playground.`;
      },
    },
    {
      id: "notes.journals",
      title: "Daily notes",
      sentence:
        "A plugin can find the note of a day and make it. The showcase uses a day far in the past.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.journals",
        "Journals.ensure",
        "Journals.get",
        "Journals.date",
        "Journals.list",
        "Journals.onDidChange",
      ],
      async run({ ctx, keep }) {
        const ws = workspace(ctx);
        keep(ctx.journals.onDidChange(ws, () => ctx.log.info("Journals")));
        const day = "1999-01-01";
        const existed = ctx.journals.get(ws, day);
        const id = await ctx.journals.ensure(ws, day);
        // A journal of that day that was there before stays.
        if (!existed.includes(id)) {
          track(ctx, "docs", id);
        }
        return `The note for ${ctx.journals.date(ws, id)} exists. Days with a note around it: ${show(ctx.journals.list(ws, { to: "1999-12-31" }).map((x) => x.date))}.`;
      },
    },
    {
      id: "notes.folders",
      title: "Organise into folders",
      sentence:
        "A plugin can make folders, move them and put notes in them.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.folders",
        "Folders.create",
        "Folders.tree",
        "Folders.rename",
        "Folders.move",
        "Folders.addDoc",
        "Folders.removeDoc",
        "Folders.remove",
        "Folders.onDidChange",
      ],
      async run({ ctx, keep }) {
        const { ws, id } = await note(ctx);
        keep(ctx.folders.onDidChange(ws, () => ctx.log.info("Folders")));
        const folder = await ctx.folders.create(ws, { name: "Showcase" });
        track(ctx, "folders", folder);
        await ctx.folders.rename(ws, folder, "Showcase folder");
        const inner = await ctx.folders.create(ws, {
          name: "Inside",
          parentId: folder,
        });
        await ctx.folders.addDoc(ws, folder, id);
        await ctx.folders.move(ws, inner, { parentId: folder });
        const tree = await ctx.folders.tree(ws);
        await ctx.folders.removeDoc(ws, folder, id);
        await ctx.folders.remove(ws, inner);
        return `Made "Showcase folder" with the playground in it, then tidied it. Top folders: ${show(tree.map((f) => f.name))}.`;
      },
    },
    {
      id: "notes.collections",
      title: "Saved lists of notes",
      sentence: "A plugin can make collections and watch what is in them.",
      needs: ["workspace.write", "storage"],
      covers: [
        "PluginContext.collections",
        "Collections.create",
        "Collections.list",
        "Collections.docs",
        "Collections.watch",
        "Collections.rename",
        "Collections.addDoc",
        "Collections.removeDoc",
        "Collections.remove",
        "Collections.onDidChange",
      ],
      async run({ ctx, keep }) {
        const { ws, id } = await note(ctx);
        keep(ctx.collections.onDidChange(ws, () => ctx.log.info("Lists")));
        const list = await ctx.collections.create(ws, {
          name: "Showcase list",
        });
        track(ctx, "collections", list);
        keep(ctx.collections.watch(ws, list, (ids) => ctx.log.info(ids.length)));
        await ctx.collections.addDoc(ws, list, id);
        await ctx.collections.rename(ws, list, "Showcase collection");
        const inside = await ctx.collections.docs(ws, list);
        await ctx.collections.removeDoc(ws, list, id);
        const spareList = await ctx.collections.create(ws, {
          name: "Showcase spare",
        });
        await ctx.collections.remove(ws, spareList);
        const names = (await ctx.collections.list(ws)).map((c) => c.name);
        return `"Showcase collection" held ${inside.length} note. Collections now: ${show(names)}.`;
      },
    },
    {
      id: "notes.workspaces",
      title: "Know your workspaces",
      sentence:
        "A plugin can list your workspaces and hears when one opens or closes.",
      covers: [
        "Workspaces.list",
        "Workspaces.onDidOpen",
        "Workspaces.onDidClose",
        "Workspaces.onDidChange",
      ],
      run({ ctx, keep }) {
        keep(ctx.workspaces.onDidOpen((ws) => ctx.log.info(ws.id)));
        keep(ctx.workspaces.onDidClose((ws) => ctx.log.info(ws.id)));
        keep(ctx.workspaces.onDidChange(() => ctx.log.info("Workspaces")));
        return ctx.workspaces
          .list()
          .map((ws) => `${ws.name ?? ws.id} (${ws.kind})`)
          .join(", ");
      },
    },
  ],
};
