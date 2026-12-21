import type { PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { hints, navigateResults, result } from "../../shared/actions";

type PickedBlock = { ref: string; doc?: string };

export async function findBlock(
  ctx: PluginContext,
  index: BlockIndex,
  embed: boolean,
  exclude?: string,
) {
  const picked = await pickBlock(ctx, index, embed, exclude);
  if (!picked) {
    return;
  }
  // The result may have disappeared while the picker was open. Recheck
  // that exact note, even if another result has the same block ID.
  const row = await index.get(picked.ref.split("#")[0], picked.doc);
  if (!row) {
    throw Error("Source no longer available");
  }
  return { ref: picked.ref, row };
}

async function pickBlock(
  ctx: PluginContext,
  index: BlockIndex,
  embed: boolean,
  exclude?: string,
) {
  const prompt = embed ? "Embed synced block" : "Insert reference";
  if (typeof document === "undefined") {
    const ref = await ctx.ui.input(prompt);
    return ref ? { ref } : undefined;
  }
  return new Promise<PickedBlock | undefined>((resolve) => {
    const panel = ctx.ui.openPanel(
      prompt,
      (el) => {
        const field = document.createElement("input");
        field.type = "search";
        field.className = "ext-field";
        field.autofocus = true;
        field.placeholder = embed
          ? "Find a block by text or paste its link…"
          : "Find a block or paste a block or PDF reference…";
        field.setAttribute("aria-label", "Find a block");
        const list = document.createElement("div");
        list.className = "ext-options hsh-results";
        const shortcuts = hints([
          ["↑ ↓", "Navigate"],
          ["Enter", embed ? "Embed" : "Insert"],
        ]);
        el.append(field, list, shortcuts);
        let revision = 0;
        const finish = (ref: string, doc: string) => {
          resolve({ ref, doc });
          panel.dispose();
        };
        let pending: Promise<void> | undefined;
        const search = async () => {
          const ticket = ++revision;
          const term = field.value.trim();
          list.replaceChildren();
          if (!term && !ctx.workspaces.current?.activeDocId) {
            return;
          }
          const ref =
            term.match(/^\(\(([\w-]+(?:#[\w-]+)?)\)\)$/)?.[1] ??
            term.match(/[?&]blockIds=([\w-]+)/)?.[1] ??
            term;
          const id = ref.split("#")[0];
          const rows = await index.search(term, exclude);
          if (ticket !== revision) {
            return;
          }
          for (const row of rows) {
            const direct = row.id === id;
            const target = direct && !embed ? ref : String(row.id);
            const label = String(row.text || row.props.name || "Block");
            const ws = ctx.workspaces.current;
            const context =
              row.doc === ws?.activeDocId
                ? "This note"
                : (ws && ctx.docs.title(ws, String(row.doc))) || "Untitled";
            list.append(
              result(
                label.slice(0, 130),
                context,
                embed ? "embed" : "link",
                () => finish(target, row.doc),
              ),
            );
          }
          if (!rows.length) {
            const empty = document.createElement("div");
            empty.className = "ext-empty";
            empty.textContent = term
              ? "No matching blocks"
              : "Type to search other documents";
            list.append(empty);
          }
        };
        let timer: ReturnType<typeof setTimeout> | undefined;
        const run = () => {
          clearTimeout(timer);
          timer = undefined;
          const task = search();
          const ticket = revision;
          pending = task.catch((e) => {
            if (ticket === revision && el.isConnected) {
              list.textContent = e.message;
            }
          });
        };
        field.oninput = () => {
          revision++;
          clearTimeout(timer);
          list.replaceChildren();
          timer = setTimeout(run, 120);
        };
        pending = search().catch(ctx.log.error);
        field.onkeydown = async (e) => {
          if (
            e.isComposing ||
            !["Enter", "ArrowDown", "ArrowUp"].includes(e.key)
          ) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          if (timer !== undefined) {
            run();
          }
          const ticket = revision;
          await pending;
          if (ticket !== revision) {
            return;
          }
          const item = list.querySelector<HTMLButtonElement>(
            e.key === "ArrowUp" ? "button:last-of-type" : "button",
          );
          if (e.key === "Enter") {
            item?.click();
          } else {
            item?.focus();
          }
        };
        navigateResults(list, field);
        const close = ctx.workspaces.onDidClose(() => panel.dispose());
        return {
          dispose() {
            clearTimeout(timer);
            revision++;
            close.dispose();
            resolve(undefined);
          },
        };
      },
      { blockId: exclude, width: 440 },
    );
  });
}
