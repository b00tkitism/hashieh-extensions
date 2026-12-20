import type { Disposable, PluginContext } from "@affine-ext/api";
import { filter, watchGraph, type Graph } from "./model";
import { graphView } from "./view";

const icon = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="M11 8l-5 7m7-7 5 7m-10 3h8"/></svg>`;
export function activate(ctx: PluginContext) {
  let index: ReturnType<typeof watchGraph> | undefined,
    panel: Disposable | undefined;
  const reset = () => {
    panel?.dispose();
    index?.dispose();
    index = panel = undefined;
  };
  ctx.onDispose(reset);
  ctx.workspaces.onDidClose(reset);
  function show() {
    const ws = ctx.workspaces.current;
    if (!ws) return ctx.ui.notify("Open a workspace to see its graph.");
    panel?.dispose();
    const model = (index ??= watchGraph(ctx, ws));
    panel = ctx.ui.openPanel(
      "Knowledge graph",
      (el) => {
        el.classList.add("ba-graph");
        el.innerHTML = `
        <div class="ba-graph-tools">
          <input type="search" class="ext-field" aria-label="Search documents" placeholder="Title or #tag" autocomplete="off">
          <select aria-label="Filter documents">
            <option value="all">All notes</option>
            <option value="local">Current + neighbors</option>
            <option value="linked">Linked only</option>
            <option value="isolated">Unlinked only</option>
          </select>
          <button type="button" aria-label="Refresh graph" title="Rescan documents">
            <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" fill="none" aria-hidden="true"><path d="M20 5v6h-6m6 0a8 8 0 1 0-2 6"/></svg>
          </button>
        </div>
        <div class="ba-graph-stage">
          <canvas tabindex="0" aria-label="Document graph. Arrow keys select notes. Enter opens a note. Plus and minus zoom; zero fits the graph."></canvas>
          <div class="ba-graph-empty"></div>
          <div class="ba-graph-zoom">
            <button type="button" aria-label="Zoom in" title="Zoom in">+</button>
            <button type="button" aria-label="Zoom out" title="Zoom out">−</button>
            <button type="button" aria-label="Fit graph" title="Fit graph">
              <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" aria-hidden="true"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/></svg>
            </button>
          </div>
        </div>
        <div class="ba-graph-info"><span role="status"></span><span aria-live="polite"></span></div>`;
        const input = el.querySelector("input")!,
          mode = el.querySelector("select")!;
        const canvas = el.querySelector("canvas")!,
          empty = el.querySelector<HTMLElement>(".ba-graph-empty")!;
        const [stats, tip] = el.querySelectorAll("span");
        const [refresh, plus, minus, fit] = el.querySelectorAll("button");
        let data: Graph | undefined,
          pending = 0,
          first: string | undefined;
        const open = (id: string) => {
          try {
            ctx.docs.open(ws, id);
            panel?.dispose();
          } catch {
            ctx.ui.notify("Document is no longer available.");
            model.refresh();
          }
        };
        const view = graphView(ctx, canvas, open, (value) => {
          tip.textContent =
            value ||
            (input.value && first
              ? "Enter opens first match"
              : "Tap a note to open · Drag to pan");
        });
        function update() {
          if (!data) return;
          const current = ctx.workspaces.current?.activeDocId;
          mode.options[1].disabled = !current;
          const { notes, edges } = filter(
            data,
            input.value,
            mode.value,
            current,
          );
          const missing = data.notes.filter((n) => n.missing).length;
          first = notes[0]?.id;
          empty.textContent = notes.length
            ? ""
            : pending
              ? "Reading links…"
              : "No matching documents";
          stats.textContent =
            `${notes.length} ${notes.length === 1 ? "note" : "notes"} · ${edges.length} ${edges.length === 1 ? "link" : "links"}` +
            (pending
              ? ` · ${pending} pending`
              : missing
                ? ` · ${missing} unavailable`
                : "");
          view.update(notes, edges, data.neighbors, current);
        }
        plus.onclick = () => view.zoom(1.4);
        minus.onclick = () => view.zoom(1 / 1.4);
        fit.onclick = () => view.fit();
        refresh.onclick = () => model.refresh();
        input.oninput = mode.onchange = update;
        input.onkeydown = (e) => {
          if (
            e.key === "Enter" &&
            !e.isComposing &&
            input.value.trim() &&
            first
          ) {
            e.preventDefault();
            open(first);
          }
        };
        const active = ctx.docs.onDidChangeActive(update);
        const hide = model.show((graph, left) => {
          data = graph;
          pending = left;
          update();
        });
        return {
          dispose() {
            hide();
            active.dispose();
            view.dispose();
            el.replaceChildren();
          },
        };
      },
      { width: 1030 },
    );
  }
  ctx.commands.register("graph.open", show);
  ctx.ui.slots.register("graph.sidebar", (el) => {
    const link = document.createElement("button");
    link.className = "ba-graph-link";
    link.type = "button";
    link.innerHTML = icon + "Graph";
    link.title = "Open knowledge graph";
    link.onclick = () => {
      el.closest("dialog")?.close();
      show();
    };
    el.append(link);
    return { dispose: () => link.remove() };
  });
}
