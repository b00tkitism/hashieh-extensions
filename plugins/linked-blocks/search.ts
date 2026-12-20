import type { PluginContext } from "@affine-ext/api";
import type { BlockIndex } from "../block-index/renderer";
import { action } from "../../shared/actions";

export function findBlock(
  ctx: PluginContext,
  index: BlockIndex,
  embed: boolean,
  exclude?: string,
) {
  const prompt = embed ? "Embed synced block" : "Insert reference";
  if (typeof document === "undefined") return ctx.ui.input(prompt);
  return new Promise<string | undefined>((resolve) => {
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
        list.className = "ext-options";
        el.append(field, list);
        let revision = 0;
        const finish = (id: string) => {
          resolve(id);
          panel.dispose();
        };
        let pending: Promise<void> | undefined;
        const search = async () => {
          const ticket = ++revision;
          const term = field.value.trim();
          list.replaceChildren();
          if (!term && !ctx.workspaces.current?.activeDocId) return;
          const ref =
            term.match(/^\(\(([\w-]+(?:#[\w-]+)?)\)\)$/)?.[1] ??
            term.match(/[?&]blockIds=([\w-]+)/)?.[1] ??
            term;
          const id = ref.split("#")[0];
          const rows = await index.query(
            `SELECT id, doc, text, props FROM blocks WHERE id != ? AND
           (id = ? OR (text != '' AND instr(lower(text),lower(?)) > 0))
           AND (? != '' OR (doc = ? AND flavour IN ('affine:paragraph','affine:list')))
           ORDER BY id = ? DESC, doc = ? DESC, length(text) LIMIT 7`,
            [
              exclude ?? "",
              id,
              term,
              term,
              ctx.workspaces.current?.activeDocId ?? "",
              id,
              ctx.workspaces.current?.activeDocId ?? "",
            ],
          );
          if (ticket !== revision) return;
          for (const row of rows) {
            const direct = row.id === id;
            const target = direct && !embed ? ref : String(row.id);
            const label = String(
              row.text || JSON.parse(String(row.props)).name || "Block",
            );
            const item = action(
              label.slice(0, 130),
              () => finish(target),
              embed ? "embed" : "link",
              "hsh-nav",
            );
            const context = document.createElement("small");
            const ws = ctx.workspaces.current;
            context.textContent =
              row.doc === ws?.activeDocId
                ? "This note"
                : (ws && ctx.docs.title(ws, String(row.doc))) || "Untitled";
            item.append(context);
            list.append(item);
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
        field.oninput = () => {
          pending = search().catch((e) => {
            list.textContent = e.message;
          });
        };
        pending = search().catch(ctx.log.error);
        field.onkeydown = async (e) => {
          if (e.isComposing || !["Enter", "ArrowDown"].includes(e.key)) return;
          e.preventDefault();
          e.stopPropagation();
          const ticket = revision;
          await pending;
          if (ticket !== revision) return;
          const first = list.querySelector("button");
          if (e.key === "Enter") first?.click();
          else first?.focus();
        };
        list.onkeydown = (e) => {
          const row = e.target;
          if (!(row instanceof HTMLButtonElement)) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const next =
              e.key === "ArrowUp"
                ? (row.previousElementSibling ?? field)
                : row.nextElementSibling;
            if (next instanceof HTMLElement) next.focus();
          }
        };
        const close = ctx.workspaces.onDidClose(() => panel.dispose());
        return {
          dispose() {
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
