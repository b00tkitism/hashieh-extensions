import {
  mountReact,
  type PluginContext,
  type SlotProps,
} from "@hashieh-ext/api";
import { useEffect, useState } from "react";

type Props = SlotProps["doc.sidebar"] & { ctx: PluginContext };

/** How many words the note beside the panel has. */
function Words({ ctx, docId, workspaceId }: Props) {
  const [words, setWords] = useState<number>();
  useEffect(() => {
    const ws = { id: workspaceId };
    let current = true;
    setWords(undefined);
    const read = async () => {
      // Undefined while this device does not have the note yet.
      const blocks = await ctx.docs.readBlocks(ws, docId);
      if (current && blocks) {
        const text = blocks.map((block) => block.text ?? "").join(" ");
        setWords(text.split(/\s+/).filter(Boolean).length);
      }
    };
    const update = () =>
      void read().catch((error) => ctx.log.warn("Cannot read the note", error));
    update();
    const watch = ctx.docs.onDidChange(ws, (event) => {
      if (event.docId === docId) update();
    });
    return () => {
      current = false;
      watch.dispose();
    };
  }, [ctx, workspaceId, docId]);
  return (
    <p role="status">{words === undefined ? "Reading" : `${words} words`}</p>
  );
}

export function activate(ctx: PluginContext) {
  ctx.ui.slots.register(
    "doc.sidebar",
    // The same component stays when the user goes to another note.
    mountReact((props: SlotProps["doc.sidebar"]) => (
      <Words ctx={ctx} {...props} />
    )),
  );
}
