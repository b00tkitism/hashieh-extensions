// A React panel beside a note. When the user goes to another note, the host
// calls update and the component stays: what was typed, and the focus, remain.
import {
  mountReact,
  type Block,
  type PluginContext,
  type SlotProps,
} from "@hashieh-ext/api";
import { useEffect, useState } from "react";

type Props = SlotProps["doc.sidebar"] & { ctx: PluginContext };

/** The headings of one note, kept current. Undefined while it loads. */
function useHeadings(ctx: PluginContext, workspaceId: string, docId: string) {
  const [found, setFound] = useState<{ docId: string; blocks?: Block[] }>();
  useEffect(() => {
    const ws = { id: workspaceId };
    let current = true;
    const read = () =>
      void ctx.docs.readBlocks(ws, docId).then(
        (blocks) => {
          if (!current) return;
          const headings = blocks?.filter((block) =>
            /^h[1-6]$/.test(String(block.props.type)),
          );
          setFound({ docId, blocks: headings });
        },
        (error) => ctx.log.warn("Cannot read the note", error),
      );
    read();
    const watch = ctx.docs.onDidChange(ws, (event) => {
      if (event.docId === docId) read();
    });
    return () => {
      current = false;
      watch.dispose();
    };
  }, [ctx, workspaceId, docId]);
  // Never show the headings of the note that the user has left.
  return found?.docId === docId ? found.blocks : undefined;
}

function Outline({ ctx, docId, workspaceId }: Props) {
  const [filter, setFilter] = useState("");
  const headings = useHeadings(ctx, workspaceId, docId);
  const shown = headings?.filter((block) =>
    block.text.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <section aria-label="Outline">
      <input
        type="search"
        aria-label="Filter headings"
        defaultValue={filter}
        onInput={(event) => setFilter(event.currentTarget.value)}
      />
      <p role="status">
        {!shown ? "Reading" : shown.length ? "" : "No headings"}
      </p>
      <ul>
        {shown?.map((block) => (
          <li
            key={block.id}
            style={{
              paddingLeft: (Number(String(block.props.type)[1]) - 1) * 8,
            }}
          >
            <button
              onClick={() =>
                ctx.docs.open({ id: workspaceId }, docId, block.id)
              }
            >
              {block.text || "Untitled"}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function activate(ctx: PluginContext) {
  ctx.ui.slots.register(
    "doc.sidebar",
    mountReact((props: SlotProps["doc.sidebar"]) => (
      <Outline ctx={ctx} {...props} />
    )),
  );
}
