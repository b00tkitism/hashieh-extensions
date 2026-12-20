import {
  BlockComponent,
  BlockViewExtension,
  LifeCycleWatcher,
} from "@blocksuite/affine/std";
import {
  InlineManagerExtension,
  InlineSpecExtension,
} from "@blocksuite/affine/std/inline";
import {
  Text,
  defineBlockSchema,
  type BlockModel,
  type BaseTextAttributes,
} from "@blocksuite/affine/store";
import type { ConfigureHost, InternalsContext } from "@affine-ext/internals";
import type { Disposable, DocHandle } from "@affine-ext/api";
import { literal } from "lit/static-html.js";
import { html } from "lit";
import { z } from "zod";
import type { BlockIndex } from "../block-index/renderer";
import type { Annotations } from "../annotations/renderer";
import { active } from "../../shared/ui";
import { locate, source, target, tools } from "../../shared/blocks";
import { actionsCSS } from "../../shared/actions";
import { connect, editorActions } from "./editor";
import { findBlock } from "./search";
import { highlightTags } from "./highlights";

const query = "ir.abnoos.linked:query",
  embed = "ir.abnoos.linked:transclusion";
let index: BlockIndex | undefined;
let jump: ((ref: string) => Promise<void>) | undefined;
let editQuery: ((doc: string, id: string, value: string) => void) | undefined;
const views = new Set<() => void>();
interface Editor extends HTMLElement {
  store: {
    id: string;
    readonly: boolean;
    schema: {
      validate(flavour: string, parent: string, children: string[]): void;
    };
    getModelsByFlavour(f: string): { id: string }[];
    addBlock(
      f: string,
      props: Record<string, unknown>,
      parent: string,
      index?: number,
    ): string;
    updateBlock(id: string, props: Record<string, unknown>): void;
    getParent(
      id: string,
    ): { id: string; flavour: string; children: { id: string }[] } | null;
    getBlock(id: string):
      | {
          model: {
            text?: {
              length: number;
              insert(
                s: string,
                at: number,
                attrs: Record<string, string>,
              ): void;
            };
          };
        }
      | undefined;
  };
}
const editors = new Set<Editor>();
let highlights: ReturnType<typeof highlightTags>;
let controls: ReturnType<typeof connect> | undefined;
async function lookup(id: string) {
  if (!index) return "";
  const [block, anchor] = id.split("#");
  const [row] = await index.query("SELECT doc,text FROM blocks WHERE id=?", [
    block,
  ]);
  if (!row) return `((${id}))`;
  if (anchor && annotation) return annotation(String(row.doc), block, anchor);
  return String(row.text);
}
let annotation:
  | ((doc: string, block: string, anchor: string) => Promise<string>)
  | undefined;
class Reference extends HTMLElement {
  private ticket = 0;
  static observedAttributes = ["data-ref"];
  attributeChangedCallback() {
    if (this.isConnected) this.update();
  }
  private update = () => {
    const ref = this.getAttribute("data-ref") ?? "";
    const ticket = ++this.ticket;
    lookup(ref)
      .then((text) => {
        if (ticket === this.ticket) this.textContent = text || `((${ref}))`;
      })
      .catch(console.error);
  };
  connectedCallback() {
    this.tabIndex = 0;
    this.title = "Go to source";
    this.setAttribute("role", "link");
    this.onclick = (e) => {
      e.stopPropagation();
      void jump?.(this.dataset.ref ?? "");
    };
    this.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        this.click();
      }
    };
    views.add(this.update);
    this.update();
  }
  disconnectedCallback() {
    this.ticket++;
    views.delete(this.update);
  }
}
type Attributes = BaseTextAttributes & {
  linkedTag?: string;
  linkedReference?: string;
};
function cell(value: unknown) {
  const text = String(value ?? "");
  return text
    .split(/(\(\([\w-]+(?:#[\w-]+)?\)\))/g)
    .map((part, i) =>
      i % 2
        ? html`<linked-inline-reference
            contenteditable="false"
            data-ref=${part.slice(2, -2)}
          ></linked-inline-reference>`
        : part,
    );
}
class LiveBlock extends BlockComponent<
  BlockModel<{ expression: string; text: Text }>
> {
  private output = "";
  private ticket = 0;
  private refresh = () => {
    const ticket = ++this.ticket;
    // Stock AFFiNE shows the plain-text parent. Avoid repeating that snapshot
    // in the fork, but keep a parent edited independently in stock visible.
    const parent = this.std.store.getParent(this.model.id);
    this.toggleAttribute(
      "data-hsh-fallback",
      parent?.flavour === "affine:paragraph" &&
        parent.text?.toString() === this.model.props.text.toString(),
    );
    this.compute()
      .then((text) => {
        if (ticket === this.ticket) {
          this.output = text;
          this.requestUpdate();
        }
      })
      .catch((err) => {
        if (ticket !== this.ticket) return;
        this.output = String(err);
        this.requestUpdate();
      });
  };
  async compute() {
    const sql = this.model.props.expression;
    return index ? JSON.stringify(await index.query(sql), null, 2) : "";
  }
  connectedCallback() {
    super.connectedCallback();
    views.add(this.refresh);
    this.refresh();
  }
  disconnectedCallback() {
    this.ticket++;
    views.delete(this.refresh);
    super.disconnectedCallback();
  }
  renderBlock() {
    if (this.model.flavour !== query) return this.results();
    return html`<div class="hsh-live-heading" contenteditable="false">
        <span>Live query</span>
        ${this.std.store.readonly
          ? null
          : html`<button
              type="button"
              class="hsh-action"
              @click=${(e: Event) => {
                e.stopPropagation();
                editQuery?.(
                  this.std.store.id,
                  this.model.id,
                  this.model.props.expression,
                );
              }}
            >
              Edit query
            </button>`}
      </div>
      ${this.results()}`;
  }
  private results() {
    if (this.model.flavour === query && this.output.startsWith("[")) {
      const rows = JSON.parse(this.output) as Record<string, unknown>[];
      if (!rows.length) return html`<span class="hsh-muted">No results</span>`;
      const keys = Object.keys(rows[0]);
      return html`<div class="hsh-live">
        <table>
          <thead>
            <tr>
              ${keys.map((k) => html`<th>${k}</th>`)}
            </tr>
          </thead>
          <tbody>
            ${rows.map(
              (row) =>
                html`<tr>
                  ${keys.map((k) => html`<td>${cell(row[k])}</td>`)}
                </tr>`,
            )}
          </tbody>
        </table>
      </div>`;
    }
    return html`<pre style="white-space:pre-wrap">
${this.output || this.model.props.text.toString()}</pre
    >`;
  }
}
class Transclusion extends LiveBlock {
  override renderBlock() {
    return html`<div
      class="hsh-synced"
      role="link"
      tabindex="0"
      title="Go to source"
      @click=${() => jump?.(this.model.props.expression)}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Enter") {
          e.preventDefault();
          void jump?.(this.model.props.expression);
        }
      }}
    >
      ${super.renderBlock()}
    </div>`;
  }
  override async compute() {
    const visited = new Set<string>();
    async function render(id: string, depth: number): Promise<string> {
      if (!index || visited.has(id) || depth > 32 || visited.size >= 500)
        return "";
      visited.add(id);
      const [row] = await index.query(
        "SELECT text,children,flavour,props FROM blocks WHERE id=?",
        [id],
      );
      if (!row) return "";
      const children = JSON.parse(String(row.children)) as string[];
      const props = JSON.parse(String(row.props));
      if (row.flavour === embed && typeof props.expression === "string")
        return render(props.expression, depth + 1);
      return [
        "  ".repeat(depth) + (row.text || props.name || `[${row.flavour}]`),
        ...(await Promise.all(children.map((k) => render(k, depth + 1)))),
      ].join("\n");
    }
    return render(this.model.props.expression, 0);
  }
}
export function configure(host: ConfigureHost) {
  customElements.define("linked-live-query", LiveBlock);
  customElements.define("linked-transclusion", Transclusion);
  customElements.define("linked-inline-reference", Reference);
  host.editor.onDidCreate<Editor>((e) => {
    for (const old of editors) {
      if (!old.isConnected) {
        highlights?.detach(old);
        controls?.detach(old);
        editors.delete(old);
      }
    }
    editors.add(e);
    highlights?.attach(e);
    controls?.attach(e);
  });
  for (const flavour of [query, embed])
    host.editor.registerSchema(
      defineBlockSchema({
        flavour,
        metadata: { version: 1, role: "content", children: [] },
        props: (internal) => ({ expression: "", text: internal.Text("") }),
      }),
    );
  const tag = InlineSpecExtension<Attributes>({
    name: "linkedTag",
    schema: z.object({ linkedTag: z.string().optional() }),
    match: (d) => !!d.attributes?.linkedTag,
    wrapper: true,
    renderer: ({ children }) =>
      html`<mark class="hashieh-tag">${children}</mark>`,
  });
  const reference = InlineSpecExtension<Attributes>({
    name: "linkedReference",
    schema: z.object({ linkedReference: z.string().optional() }),
    match: (d) => !!d.attributes?.linkedReference,
    renderer: ({ delta }) =>
      html`<linked-inline-reference
        contenteditable="false"
        data-ref=${delta.attributes?.linkedReference}
      ></linked-inline-reference>`,
  });
  // The preset explicitly lists the inline specs it consumes. Extend this
  // editor's instance after DI setup and before it creates any rich text.
  const manager = InlineManagerExtension<Attributes>({
    id: "DefaultInlineManager",
    specs: [],
  }).identifier;
  class InlineContributions extends LifeCycleWatcher {
    static override key = "ir.abnoos.linked.inlines";
    private editor?: HTMLElement;
    override mounted() {
      this.editor = this.std.host;
      highlights?.attach(this.editor);
      controls?.attach(this.editor);
    }
    override unmounted() {
      if (this.editor) {
        highlights?.detach(this.editor);
        controls?.detach(this.editor);
        for (const e of editors) if (e === this.editor) editors.delete(e);
      }
      this.editor = undefined;
    }
    override created() {
      const instance = this.std.getOptional(manager);
      if (instance)
        instance.specs.push(
          this.std.get(tag.identifier),
          this.std.get(reference.identifier),
        );
    }
  }
  host.editor.registerView(
    ["page", "edgeless", "mobile-page", "mobile-edgeless"],
    () => editorActions,
  );
  host.editor.registerView(
    [
      "page",
      "edgeless",
      "mobile-page",
      "mobile-edgeless",
      "preview-page",
      "preview-edgeless",
    ],
    () => [
      BlockViewExtension(query, literal`linked-live-query`),
      BlockViewExtension(embed, literal`linked-transclusion`),
      tag,
      reference,
      InlineContributions,
    ],
  );
}
export function activate(ctx: InternalsContext) {
  if (typeof document !== "undefined") controls = connect(ctx, editors);
  ctx.ui.injectStyle(
    actionsCSS +
      `
    .hsh-live-heading { display:flex; align-items:center; justify-content:space-between; color:var(--affine-v2-text-secondary,#777); font-size:13px }
    .hsh-live-heading button.hsh-action { font-size:13px; border:none; color:var(--affine-primary-color,#1e96eb); background:transparent }
    .hsh-live-heading button.hsh-action:hover { background:var(--affine-hover-color,#8881) }
    linked-inline-reference { cursor:pointer; color:var(--affine-primary-color,#1e96eb); text-decoration:underline;
      text-underline-offset:3px; text-decoration-color:var(--affine-divider-color,#8886) }
    .hsh-synced { cursor:pointer }
    .hsh-synced:hover, linked-inline-reference:hover { background:var(--affine-hover-color,#8881) }
    .hsh-live { max-height:40vh; overflow:auto; margin:4px 0 10px; border:1px solid var(--affine-border-color,#aaa5); border-radius:8px }
    .hsh-live table { width:100%; text-align:start; border-collapse:collapse; font:14px/1.5 var(--affine-font-family,system-ui) }
    .hsh-live :is(th,td) { text-align:start; padding:6px 12px; border-bottom:1px solid var(--affine-border-color,#aaa4) }
    .hsh-live th { background:var(--affine-v2-layer-background-secondary,#8881); font-weight:500 }
    .hsh-live tr:last-child td { border-bottom:none }
    .affine-paragraph-rich-text-wrapper:has(+ .affine-block-children-container > [data-hsh-fallback]) { display:none }
    .affine-block-children-container:has(> [data-hsh-fallback]) { padding-inline-start:0 !important }
    linked-transclusion pre { font:inherit; border-inline-start:3px solid var(--affine-primary-color,#1e96eb); padding-inline-start:12px; margin:4px 0 }
  `,
  );
  highlights = highlightTags(ctx);
  for (const editor of editors) highlights?.attach(editor);
  index = ctx.plugins.exports<BlockIndex>("ir.abnoos.block-index");
  editQuery = (doc, id, value) => {
    const ws = ctx.workspaces.current;
    if (!ws || ws.activeDocId !== doc) return;
    const at = { workspace: ws.id, doc, id, selected: "", offset: -1 };
    const editor = tools().inspect;
    void ctx.commands
      .execute(
        editor ? "blocks.sql" : "linked.query",
        at,
        editor ? value : null,
        value,
      )
      .catch((e) => ctx.ui.notify(String(e)));
  };
  jump = async (ref) => {
    const id = ref.split("#")[0];
    const [row] = await index!.query("SELECT doc FROM blocks WHERE id=?", [id]);
    if (row) locate(ctx, String(row.doc), id);
    else ctx.ui.notify("Source no longer available");
  };
  const refresh = () => views.forEach((fn) => fn());
  const sub: Disposable = index.onDidChange(refresh);
  annotation = async (docId, block, anchor) => {
    const api = ctx.plugins.exports<Annotations>("ir.abnoos.annotations");
    return (
      (await api.resolve(docId, block, anchor)) ?? `((${block}#${anchor}))`
    );
  };
  ctx.onDispose(() => {
    controls = undefined;
    highlights = undefined;
    sub.dispose();
    index = undefined;
    annotation = undefined;
    jump = undefined;
    editQuery = undefined;
    views.clear();
    editors.clear();
  });
  refresh();
  function edit(doc: DocHandle, write: (store: Editor["store"]) => void) {
    // A prompt or index lookup can outlive the document that opened it.
    if (ctx.workspaces.current?.activeDocId !== doc.id)
      throw Error("Document changed");
    const editor = [...editors].find(
      (e) => e.isConnected && e.store.id === doc.id,
    );
    if (!editor || editor.store.readonly)
      throw Error("Open an editable document");
    // The host checks the original workspace and current write permission.
    // Nested BlockSuite transactions inherit this outer transaction's origin.
    doc.transact(() => write(editor.store));
  }
  function insert(
    doc: DocHandle,
    flavour: string,
    expression: string,
    text: string,
    after?: string,
  ) {
    edit(doc, (store) => {
      const container = after ? store.getParent(after) : null;
      const note = container ?? store.getModelsByFlavour("affine:note")[0];
      if (!note) throw Error("No note in this document");
      if (after && !container) throw Error("Source block removed");
      // Yjs batches changes but does not roll back a thrown exception. Check
      // both relationships before creating the readable stock fallback.
      store.schema.validate(
        "affine:paragraph",
        container?.flavour ?? "affine:note",
        [flavour],
      );
      const fallback = new Text(text || `((${expression}))`);
      const child = { expression, text: new Text(text) };
      const position = container
        ? container.children.findIndex((c) => c.id === after) + 1
        : undefined;
      const parent = store.addBlock(
        "affine:paragraph",
        { text: fallback },
        note.id,
        position,
      );
      store.addBlock(flavour, child, parent);
    });
  }
  ctx.commands.register("linked.copy", async (arg) => {
    const at = target(ctx, arg);
    const block = await source(ctx, await active(ctx), at, true);
    if (!block) return;
    await navigator.clipboard.writeText(`((${block.id}))`);
    ctx.ui.notify("Block reference copied");
  });
  ctx.commands.register("linked.query", async (arg, initial, previous) => {
    const at = target(ctx, arg);
    const doc = await active(ctx);
    const sql =
      typeof initial === "string"
        ? initial
        : await ctx.ui.input(
            "SQL query",
            typeof previous === "string"
              ? previous
              : "SELECT text FROM blocks LIMIT 10",
          );
    if (!sql) return;
    await index?.query(sql);
    if (at && typeof previous === "string") {
      edit(doc, (store) => {
        const block = doc.block(at.id);
        if (block?.flavour !== query || block.props.expression !== previous)
          throw Error("Query changed. Reopen it before saving.");
        const parent = store.getParent(at.id);
        const fallback = "Query: " + sql;
        store.updateBlock(at.id, { expression: sql });
        doc.setText(at.id, fallback);
        if (
          parent?.flavour === "affine:paragraph" &&
          doc.block(parent.id)?.text === block.text
        )
          doc.setText(parent.id, fallback);
      });
      return;
    }
    insert(doc, query, sql, "Query: " + sql, at?.id);
  });
  ctx.commands.register("linked.embed", async (arg) => {
    const at = target(ctx, arg);
    const doc = await active(ctx);
    const id = await findBlock(ctx, index!, true, at?.id);
    if (id) insert(doc, embed, id, await lookup(id), at?.id);
  });
  for (const tag of [true, false])
    ctx.commands.register(tag ? "linked.tag" : "linked.ref", async (arg) => {
      const at = target(ctx, arg);
      const doc = await active(ctx);
      const current = at && doc.block(at.id);
      const block = await source(
        ctx,
        doc,
        current && /^affine:(paragraph|list|code)$/.test(current.flavour)
          ? at
          : undefined,
      );
      if (!block) return;
      const value = tag
        ? (await ctx.ui.input("Tag"))?.trim().replace(/^#/, "")
        : await findBlock(ctx, index!, false, block.id);
      if (!value) return;
      if (tag && !/^[\p{L}\p{M}\p{N}_/-]+$/u.test(value))
        throw Error(
          "Use letters, numbers, underscores, slashes or hyphens in tags",
        );
      edit(doc, (store) => {
        const text = store.getBlock(block.id)?.model.text;
        if (!text) throw Error("Choose a text block");
        text.insert(
          tag ? `${text.length ? " " : ""}#${value}` : `((${value}))`,
          !tag && at && at.id === block.id && at.offset >= 0
            ? Math.min(at.offset + at.selected.length, text.length)
            : text.length,
          tag ? { linkedTag: value } : { linkedReference: value },
        );
      });
    });
}
