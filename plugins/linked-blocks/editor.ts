import { html } from "lit";
import { TextSelection } from "@blocksuite/affine/std";
import type { InternalsContext } from "@affine-ext/internals";
import { action, icons, type Icon } from "../../shared/actions";
import { changed, contribute, tools, type Target } from "../../shared/blocks";

type Model = { id: string; flavour: string; text?: { toString(): string } };
type Point = { blockId: string; index: number; length: number };
type Host = HTMLElement & {
  store: {
    id: string;
    readonly: boolean;
    getBlock(id: string): { model: Model } | undefined;
  };
  std: {
    selection: {
      value: { from?: Point; to?: Point; blockId?: string }[];
      create(
        type: typeof TextSelection,
        opts: { from: Point; to: null },
      ): unknown;
      setGroup(key: string, list: unknown[]): void;
    };
  };
};
type Toolbar = { host: Host; getCurrentModel(): Model | null };
type Slash = { std: { host: Host }; model: Model };
type Key = { identifierName: string; variant: string };
type Module = { config: { actions: unknown[] } };
type Container = {
  getFactory(key: Key): ((provider: unknown) => Module) | undefined;
  addFactory(
    key: Key,
    factory: (provider: unknown) => unknown,
    options?: { override: boolean },
  ): void;
};
let runtime: InternalsContext | undefined;
const text = (model: Model) =>
  ["affine:paragraph", "affine:list"].includes(model.flavour);
function context(host: Host, model?: Model | null) {
  const ws = runtime?.workspaces.current;
  if (!ws || host.store.id !== ws.activeDocId || !host.isConnected) return;
  const selections = host.std.selection.value.filter(
    (s) => s.from || s.blockId,
  );
  if (!model && (selections.length > 1 || selections[0]?.to)) return;
  const selection = selections[0];
  const point = selection?.from;
  const id = model?.id ?? point?.blockId ?? selection?.blockId;
  if (!id) return;
  const block = host.store.getBlock(id)?.model;
  if (
    !block ||
    block.flavour === "affine:page" ||
    block.flavour === "affine:note"
  )
    return;
  const offset = point?.blockId === id && !selection?.to ? point.index : -1;
  const value = block.text?.toString() ?? "";
  const range =
    offset < 0 ? "" : value.slice(offset, offset + (point?.length ?? 0));
  const selected = range.trim() === value.trim() ? "" : range;
  const at: Target = {
    workspace: ws.id,
    doc: host.store.id,
    id,
    selected,
    offset,
  };
  return { at, block, writable: !host.store.readonly };
}
type Selection = NonNullable<ReturnType<typeof context>>;
type Entry = { label: string; icon: Icon; command: string; primary?: boolean };
function actions({ at, block, writable }: Selection) {
  const offers = tools();
  const entries: Entry[] = [];
  const add = (label: string, icon: Icon, command: string, primary = false) =>
    entries.push({ label, icon, command, primary });
  if (
    (text(block) || block.flavour === "affine:code") &&
    writable &&
    offers.cards
  ) {
    const saved = offers.cards.includes(at.id);
    add(
      saved
        ? "Edit flashcard"
        : at.selected.trim()
          ? "Hide selection on flashcard"
          : "Make flashcard",
      saved ? "cards" : "newCard",
      saved ? "flashcards.edit" : "flashcards.add",
      true,
    );
  }
  if (block.flavour === "affine:image" && offers.imageText && writable)
    add("Read image text", "imageText", "ocr.image", true);
  if (offers.inspect)
    add("Properties and backlinks", "inspect", "blocks.inspect");
  add("Copy block reference", "copy", "linked.copy");
  if (writable && text(block)) {
    add("Tag block", "tags", "linked.tag");
    add("Insert reference", "link", "linked.ref");
    add("Embed synced block", "embed", "linked.embed");
  }
  return entries;
}
function run(command: string, at: Target) {
  const ctx = runtime;
  if (!ctx) return;
  void ctx.commands.execute(command, at).catch((e) => ctx.ui.notify(e.message));
}
const icon = (name: Icon) =>
  html`<svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d=${icons[name]}></path>
  </svg>`;

// Use the pinned editor's named service variants on its own DI container.
// The toolbar module is shared by multiple editors: clone its config, never
// append to the upstream actions array. Keep previews free of edit controls.
export const editorActions = {
  setup(container: unknown) {
    const di = container as Container;
    const key = {
      identifierName: "AffineToolbarModuleIdentifier",
      variant: "custom:affine:*",
    };
    const previous = di.getFactory(key);
    const groups = [true, false].map((primary) => ({
      id: primary ? "x.hashieh" : "b.hashieh",
      placement: primary ? 2 : 4, // BlockSuite ActionPlacement.End / More
      generate(cx: Toolbar) {
        const selected = context(cx.host, cx.getCurrentModel());
        const items = selected
          ? actions(selected).filter((a) => !!a.primary === primary)
          : [];
        return {
          when: items.length > 0,
          actions: items.map(({ label, icon: name, command }, i) => ({
            id: `hashieh-${i}-${command.replace(".", "-")}`,
            label,
            icon: icon(name),
            tooltip: primary ? label : undefined,
            run: () => run(command, selected!.at),
          })),
        };
      },
    }));
    di.addFactory(
      key,
      (provider) => {
        const base = previous?.(provider);
        return {
          ...base,
          config: {
            ...base?.config,
            actions: [...(base?.config.actions ?? []), ...groups],
          },
        };
      },
      { override: true },
    );
    di.addFactory(
      { identifierName: "affine-slash-menu-widget-config", variant: "hashieh" },
      () => ({
        items({ std, model }: Slash) {
          const info = context(std.host, model);
          if (!info?.writable || !text(model)) return [];
          const entries = actions(info).filter(
            (a) => a.command !== "linked.copy",
          );
          entries.push({
            label: "Live SQL query",
            icon: "query",
            command: tools().inspect ? "blocks.sql" : "linked.query",
          });
          if (tools().inspect)
            entries.push(
              { label: "Browse tags", icon: "tags", command: "blocks.tags" },
              {
                label: "Live dashboard",
                icon: "pin",
                command: "blocks.dashboard",
              },
            );
          if (tools().cards)
            entries.push({
              label: "Review this document",
              icon: "review",
              command: "flashcards.document",
            });
          return entries.map(({ label, icon: name, command }, i) => ({
            name: label,
            icon: icon(name),
            group: `8_Notes@${i}`,
            searchAlias: [
              command.split(".")[1],
              ...(command === "linked.embed" ? ["transclude"] : []),
              ...(command === "blocks.sql" ? ["query", "workspace sql"] : []),
            ],
            action: ({ std, model }: Slash) => {
              // BlockSuite has now removed the slash command text.
              const after = context(std.host, model);
              if (after) run(command, after.at);
            },
          }));
        },
      }),
    );
  },
};

export function connect(ctx: InternalsContext, editors: Set<HTMLElement>) {
  runtime = ctx;
  const events = new AbortController();
  const { signal } = events;
  const current = () => {
    const active = [...editors].filter(
      (e) =>
        e.isConnected &&
        (e as Host).store.id === ctx.workspaces.current?.activeDocId,
    ) as Host[];
    return (
      active.find((e) => e.contains(document.activeElement)) ??
      active.find((e) => !e.store.readonly) ??
      active[0]
    );
  };
  const find = (editor: HTMLElement, id: string) =>
    editor.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`);
  const badges = new Map<HTMLElement, HTMLButtonElement>();
  const observers = new Map<HTMLElement, MutationObserver>();
  let frame = 0;
  function draw() {
    frame = 0;
    const editor = current();
    const cards = new Set(editor?.store.readonly ? [] : tools().cards);
    for (const [node, badge] of badges) {
      if (
        !editor?.contains(node) ||
        !cards.has(node.dataset.blockId!) ||
        !badge.isConnected
      ) {
        badge.remove();
        badges.delete(node);
      }
    }
    if (!editor) return;
    for (const id of cards) {
      const node = find(editor, id);
      const outer = node?.querySelector(":scope > .affine-block-component");
      if (!node || !outer || badges.has(node)) continue;
      const badge = action(
        "",
        () => {
          const info = context(editor, editor.store.getBlock(id)?.model);
          if (info?.writable && info.at.id === id)
            run("flashcards.edit", info.at);
        },
        "cards",
        "hsh-card-marker",
      );
      badge.title = "Edit flashcard";
      badge.setAttribute("aria-label", badge.title);
      badge.contentEditable = "false";
      badge.onpointerdown = (e) => {
        if (e.pointerType === "mouse") e.preventDefault();
        e.stopPropagation();
      };
      badge.addEventListener("click", (e) => e.stopPropagation());
      outer.append(badge);
      badges.set(node, badge);
    }
  }
  function refresh() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  const attach = (editor: HTMLElement) => {
    if (observers.has(editor)) return;
    const observer = new MutationObserver((list) => {
      if (
        list.some((m) =>
          [...m.addedNodes, ...m.removedNodes].some(
            (n) =>
              n instanceof Element &&
              (n.matches("[data-block-id],.affine-block-component") ||
                n.querySelector("[data-block-id]")),
          ),
        )
      )
        refresh();
    });
    observer.observe(editor, { childList: true, subtree: true });
    observers.set(editor, observer);
    refresh();
  };
  const detach = (editor: HTMLElement) => {
    observers.get(editor)?.disconnect();
    observers.delete(editor);
    refresh();
  };
  contribute(ctx, (t) => {
    t.linked = true;
    const editor = current();
    if (!editor) return;
    const active = context(editor);
    t.current = active?.at;
    t.writable = !editor.store.readonly;
    t.collapse = (at) => {
      if (
        at.doc !== editor.store.id ||
        at.id !== active?.at.id ||
        at.offset !== active.at.offset ||
        at.selected !== active.at.selected
      )
        return;
      const { selection } = editor.std;
      selection.setGroup("note", [
        selection.create(TextSelection, {
          from: {
            blockId: at.id,
            index: at.offset + at.selected.length,
            length: 0,
          },
          to: null,
        }),
      ]);
    };
    t.locate = (id) => {
      const node = find(editor, id);
      if (!node) return false;
      node.scrollIntoView({ block: "center" });
      node.animate(
        [{ background: "rgba(30,150,235,.22)" }, { background: "transparent" }],
        1500,
      );
      return true;
    };
  });
  document.addEventListener(changed, refresh, { signal });
  document.addEventListener(
    "keydown",
    (e) => {
      if (
        !e.altKey ||
        !e.shiftKey ||
        e.code !== "KeyC" ||
        e.isComposing ||
        e.repeat
      )
        return;
      const editor = current();
      if (!editor || !editor.contains(e.target as Node)) return;
      const info = context(editor);
      const command =
        info && actions(info).find((a) => a.command.startsWith("flashcards."));
      if (!command) return;
      e.preventDefault();
      e.stopPropagation();
      run(command.command, info.at);
    },
    { capture: true, signal },
  );
  document.addEventListener(
    "click",
    (e) => {
      if (
        e.button ||
        e.shiftKey ||
        e.ctrlKey ||
        e.metaKey ||
        !(e.target instanceof Element)
      )
        return;
      const editor = current();
      const line = e.target.closest("v-line");
      if (!line || !editor?.contains(line) || !getSelection()?.isCollapsed)
        return;
      const ranges = CSS.highlights?.get("hashieh-tags");
      if (!ranges) return;
      for (const r of ranges) {
        if (!(r instanceof Range) || !line.contains(r.startContainer)) continue;
        if (
          ![...r.getClientRects()].some(
            (b) =>
              b.left <= e.clientX &&
              e.clientX <= b.right &&
              b.top <= e.clientY &&
              e.clientY <= b.bottom,
          )
        )
          continue;
        if (tools().inspect)
          void ctx.commands
            .execute("blocks.tags", r.toString().slice(1))
            .catch(ctx.log.error);
        return;
      }
    },
    { signal },
  );
  ctx.ui.injectStyle(`
    button.hsh-action.hsh-card-marker { position:absolute; inset-inline-end:-27px; top:0; border:none;
      min-height:24px; width:24px; padding:3px; color:var(--affine-primary-color,#1e96eb); background:transparent }
    button.hsh-action.hsh-card-marker:hover { background:var(--affine-hover-color,#8882) }
    @media (max-width:640px) {
      button.hsh-action.hsh-card-marker { inset-inline-end:-17px; width:30px; min-height:32px; touch-action:manipulation }
      .affine-block-component:has(> .hsh-card-marker) { padding-inline-end:15px }
    }
  `);
  ctx.onDispose(() => {
    runtime = undefined;
    events.abort();
    cancelAnimationFrame(frame);
    observers.forEach((o) => o.disconnect());
    badges.forEach((b) => b.remove());
    observers.clear();
    badges.clear();
  });
  ctx.workspaces.onDidOpen(refresh);
  ctx.workspaces.onDidClose(refresh);
  editors.forEach(attach);
  return { attach, detach };
}
