import type { DocHandle } from "@affine-ext/api";

import {
  change,
  noteBlock,
  openPlayground,
  paragraph,
  playground,
  show,
  wait,
  type Area,
} from "./common";
import { BOARD, CARD, registerCard, registerInlineText, seen } from "./configure";

const needs = ["workspace.write", "storage"] as const;

/** A new line in the playground, so that demos do not disturb each other. */
function line(doc: DocHandle, text: string) {
  return change(doc, () =>
    doc.insertBlock(noteBlock(doc), { flavour: "affine:paragraph", text }),
  );
}

export const blocks: Area = {
  id: "blocks",
  title: "Blocks and text",
  demos: [
    {
      id: "blocks.read",
      title: "Read the blocks of a note",
      sentence:
        "A plugin can read every block of a note, and the one that contains it.",
      needs: [...needs],
      covers: [
        "DocBlocks.blocks",
        "DocBlocks.block",
        "DocBlocks.parent",
        "DocBlocks.textRuns",
      ],
      async run({ ctx }) {
        const doc = await playground(ctx);
        const id = paragraph(doc);
        const block = doc.block(id);
        return `${doc.blocks().length} blocks. The first line says "${block?.text}" (${doc.textRuns(id).length} styled part) and sits in ${doc.block(doc.parent(id) ?? "")?.flavour}.`;
      },
    },
    {
      id: "blocks.write",
      title: "Add, change, move and delete blocks",
      sentence:
        "A plugin can write new lines into a note, change them, move them and remove them.",
      needs: [...needs],
      covers: [
        "DocBlocks.insertBlock",
        "DocBlocks.updateBlock",
        "DocBlocks.moveBlock",
        "DocBlocks.deleteBlock",
        "DocBlocks.setText",
      ],
      async run({ ctx }) {
        const doc = await playground(ctx);
        const first = line(doc, "Written by the showcase");
        const second = line(doc, "To be removed");
        const heading = change(doc, () => {
          doc.setText(first, "Rewritten by the showcase");
          return doc.insertBlock(noteBlock(doc), {
            flavour: "affine:paragraph",
            text: "A heading",
          });
        });
        // A block just added can only be updated after that step is done.
        change(doc, () => {
          doc.updateBlock(heading, { type: "h3" });
          doc.moveBlock(heading, noteBlock(doc), first);
          doc.deleteBlock(second);
        });
        return `Added a heading and a line above each other, rewrote the line and removed another. Text now: "${doc.block(first)?.text}".`;
      },
    },
    {
      id: "blocks.format",
      title: "Style and replace words",
      sentence:
        "A plugin can make words bold or linked, and replace only the letters it means to.",
      needs: [...needs],
      covers: [
        "DocBlocks.formatText",
        "DocBlocks.replaceText",
        "DocBlocks.applyTextEdits",
      ],
      async run({ ctx }) {
        const doc = await playground(ctx);
        const id = line(doc, "Make this word bold");
        change(doc, () => {
          doc.formatText(id, 0, 4, { bold: true });
          doc.replaceText(id, 5, 4, "that", { inherit: "left" });
          doc.applyTextEdits([
            { id, start: 10, expected: "word", replacement: "text" },
          ]);
        });
        return `The line now says "${doc.block(id)?.text}".`;
      },
    },
    {
      id: "blocks.transact",
      title: "Group changes into one Undo step",
      sentence:
        "A plugin can make several changes that one Undo takes back, and hears about changes.",
      needs: [...needs],
      covers: ["DocChanges.transact", "DocChanges.onDidChange"],
      async run({ ctx, keep, say }) {
        const doc = await playground(ctx);
        const changes: string[] = [];
        const watch = keep(
          doc.onDidChange((change) =>
            changes.push(`${change.added.length} added`),
          ),
        );
        const add = (text: string) =>
          doc.insertBlock(noteBlock(doc), {
            flavour: "affine:paragraph",
            text,
          });
        doc.transact(
          () => {
            add("First of a pair");
            add("Second of a pair");
          },
          { undo: "step" },
        );
        await wait(200);
        watch.dispose();
        say("Press Undo once in the playground to take both lines back.");
        return `Heard about: ${show(changes)}.`;
      },
    },
    {
      id: "blocks.database",
      title: "Turn blocks into a table of records",
      sentence: "A plugin can insert a database block and work with it.",
      needs: [...needs],
      covers: ["DocBlocks.database"],
      async run({ ctx }) {
        const doc = await playground(ctx);
        const id = change(doc, () =>
          doc.insertBlock(noteBlock(doc), {
            flavour: "affine:database",
            props: { title: "Small table" },
          }),
        );
        return `Inserted the database "${doc.database(id).title}".`;
      },
    },
    {
      id: "blocks.card",
      title: "Add a new kind of block",
      sentence:
        "A plugin can invent its own block, such as a card with a counter, which you can edit like any other line.",
      needs: [...needs],
      covers: [
        "ConfigureHost.registerBlock",
        "ConfigureHost.registerBlock().flavour",
        "ConfigureHost.registerBlock().version",
        "ConfigureHost.registerBlock().label",
        "ConfigureHost.registerBlock().children",
        "ConfigureHost.registerBlock().editableText",
        "ConfigureHost.registerBlock().defaults",
        "ConfigureHost.registerBlock().storage",
        "ConfigureHost.registerBlock().storage.defaults",
        "ConfigureHost.registerBlock().storage.decode",
        "ConfigureHost.registerBlock().storage.encode",
        "ConfigureHost.registerBlock().export",
        "ConfigureHost.registerBlock().export.markdown",
        "ConfigureHost.registerBlock().export.html",
        "ConfigureHost.registerBlock().import",
        "ConfigureHost.registerBlock().import.fence",
        "ConfigureHost.registerBlock().import.parse",
        "ConfigureHost.registerBlock().mount",
        "ConfigureHost.registerBlock().mount.id",
        "ConfigureHost.registerBlock().mount.docId",
        "ConfigureHost.registerBlock().mount.readonly",
        "ConfigureHost.registerBlock().mount.selected",
        "ConfigureHost.registerBlock().mount.onCanvas",
        "ConfigureHost.registerBlock().mount.renderChildren",
        "ConfigureHost.registerBlock().mount.renderText",
        "MountedView.update",
        "MountedView.dispose",
        "DocCustomBlocks.insertCustomBlock",
        "DocCustomBlocks.customBlock",
        "DocCustomBlocks.readCustomBlock",
        "DocCustomBlocks.updateCustomBlock",
        "contributes blockFlavours",
      ],
      async run(t) {
        // The block types were registered when the app started.
        void registerCard;
        const doc = await openPlayground(t);
        const id = change(doc, () => doc.insertCustomBlock({
          flavour: CARD,
          text: "A card",
          props: { title: "Showcase card", count: 0 },
        }));
        const block = doc.customBlock<{ title: string; count: number }>(id);
        change(doc, () =>
          doc.updateCustomBlock(id, {
            props: { count: (block?.props.count as number) + 1 },
          }),
        );
        await wait(300);
        const state = doc.readCustomBlock(id);
        return `Inserted the card (org.affine.showcase:card) and counted to 1. Stored state: ${state?.status}. ${seen.card}`;
      },
    },
    {
      id: "blocks.board",
      title: "A block that also lives on the canvas",
      sentence:
        "A plugin block can be placed, resized and connected on the drawing canvas too.",
      needs: [...needs],
      covers: [
        "ConfigureHost.registerBlock().canvas",
        "ConfigureHost.registerBlock().canvas.minSize",
        "ConfigureHost.registerBlock().canvas.resize",
        "ConfigureHost.registerBlock().canvas.connectable",
        "ConfigureHost.registerBlock().canvas.renderStatic",
      ],
      async run(t) {
        void registerCard;
        const doc = await openPlayground(t);
        change(doc, () =>
          doc.insertCustomBlock({
            flavour: BOARD,
            text: "A board",
            props: { label: "Showcase board" },
          }),
        );
        return "Inserted a board block. Switch the playground to Edgeless and add it from the canvas to resize it.";
      },
    },
    {
      id: "blocks.inline",
      title: "Special words inside a line",
      sentence:
        "A plugin can colour a piece of text or turn it into a small button.",
      needs: [...needs],
      covers: [
        "ConfigureHost.registerInline",
        "ConfigureHost.registerInline().fields",
        "ConfigureHost.registerInline().prefix",
        "ConfigureHost.registerInline().suffix",
        "ConfigureHost.registerInline().mount",
        "InlineProps.fields",
        "InlineProps.docId",
        "InlineProps.blockId",
        "InlineProps.readonly",
        "InlineProps.range",
        "DocCustomBlocks.insertInline",
        "DocCustomBlocks.setInline",
        "contributes inlineAttributes",
      ],
      async run(t) {
        void registerInlineText;
        const doc = await openPlayground(t);
        const id = line(doc, "Colour me: ");
        change(doc, () => {
          doc.setInline(id, 0, 6, { showcaseHighlight: "1" }, "Colour");
          doc.insertInline(id, 11, "((chip))", {
            showcaseChip: "chip",
            showcaseTone: "warm",
          });
        });
        await wait(300);
        return `Coloured a word and added a button-like chip (showcaseHighlight, showcaseChip, showcaseTone). ${seen.chip}`;
      },
    },
    {
      id: "blocks.shared-text",
      title: "Text that several people can edit",
      sentence:
        "A plugin can keep its own text on a block, which merges edits from several people.",
      needs: [...needs],
      covers: [
        "DocTexts.sharedText",
        "SharedText.value",
        "SharedText.set",
        "SharedText.edit",
        "SharedText.onDidChange",
      ],
      async run({ ctx, keep }) {
        const doc = await playground(ctx);
        const text = doc.sharedText(paragraph(doc), "note");
        let events = 0;
        keep(text.onDidChange(() => events++));
        change(doc, () => {
          text.set("Hello");
          text.edit([{ start: 5, expected: "", replacement: " world" }]);
        });
        await wait(100);
        return `The kept text says "${text.value}" and reported ${events} change(s).`;
      },
    },
    {
      id: "blocks.records",
      title: "Keep data on a block",
      sentence:
        "A plugin can attach its own data to a block, which travels with the note.",
      needs: [...needs],
      covers: [
        "DocRecords.records",
        "DocRecords.records().keys",
        "DocRecords.records().entries",
        "StorageMap.get",
        "StorageMap.set",
        "StorageMap.delete",
        "DocRecords.watchRecords",
      ],
      async run({ ctx, keep }) {
        const doc = await playground(ctx);
        const id = paragraph(doc);
        const heard: string[] = [];
        keep(doc.watchRecords(id, (event) => heard.push(...event.keys)));
        const records = doc.records(id);
        change(doc, () => {
          records.set("stars", 3);
          records.set("temp", true);
          records.delete("temp");
        });
        await wait(100);
        return `Stored ${show(records.entries())} (keys ${show(records.keys())}, stars ${records.get("stars")}). Told about: ${show(heard)}.`;
      },
    },
  ],
};
