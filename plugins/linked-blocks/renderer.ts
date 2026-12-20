import { BlockComponent, BlockViewExtension, LifeCycleWatcher } from "@blocksuite/affine/std";
import { InlineManagerExtension, InlineSpecExtension } from "@blocksuite/affine/std/inline";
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
import { active, choose } from "../../shared/ui";
import { highlightTags } from "./highlights";

const query = "ir.abnoos.linked:query",
  embed = "ir.abnoos.linked:transclusion";
let index: BlockIndex | undefined;
const views = new Set<() => void>();
interface Editor extends HTMLElement {
  store: {
    id: string;
    readonly: boolean;
    schema: { validate(flavour: string, parent: string, children: string[]): void };
    getModelsByFlavour(f: string): { id: string }[];
    addBlock(f: string, props: Record<string, unknown>, parent: string): string;
    getBlock(id: string):
      | {
          model: {
            text?: {
              length: number;
              insert(s: string, at: number, attrs: Record<string, string>): void;
            };
          };
        }
      | undefined;
  };
}
const editors = new Set<Editor>();
let highlights: ReturnType<typeof highlightTags>;
async function lookup(id: string) {
  if (!index) return "";
  const [block, anchor] = id.split("#");
  const [row] = await index.query("SELECT doc,text FROM blocks WHERE id=?", [block]);
  if (!row) return `((${id}))`;
  if (anchor && annotation) return annotation(String(row.doc), block, anchor);
  return String(row.text);
}
let annotation: ((doc: string, block: string, anchor: string) => Promise<string>) | undefined;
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
    views.add(this.update);
    this.update();
  }
  disconnectedCallback() {
    this.ticket++;
    views.delete(this.update);
  }
}
type Attributes = BaseTextAttributes & { linkedTag?: string; linkedReference?: string };
class LiveBlock extends BlockComponent<BlockModel<{ expression: string; text: Text }>> {
  private output = "";
  private ticket = 0;
  private refresh = () => {
    const ticket = ++this.ticket;
    this.compute()
      .then((text) => {
        if (ticket === this.ticket) {
          this.output = text;
          this.requestUpdate();
        }
      })
      .catch((err) => {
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
    views.delete(this.refresh);
    super.disconnectedCallback();
  }
  renderBlock() {
    return html`<pre style="white-space:pre-wrap">
${this.output || this.model.props.text.toString()}</pre>`;
  }
}
class Transclusion extends LiveBlock {
  override async compute() {
    const visited = new Set<string>();
    async function render(id: string, depth: number): Promise<string> {
      if (!index || visited.has(id) || depth > 32 || visited.size >= 500) return "";
      visited.add(id);
      const [row] = await index.query("SELECT text,children,flavour,props FROM blocks WHERE id=?", [
        id,
      ]);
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
        editors.delete(old);
      }
    }
    editors.add(e);
    highlights?.attach(e);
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
    renderer: ({ children }) => html`<mark class="hashieh-tag">${children}</mark>`,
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
    }
    override unmounted() {
      if (this.editor) {
        highlights?.detach(this.editor);
        for (const e of editors) if (e === this.editor) editors.delete(e);
      }
      this.editor = undefined;
    }
    override created() {
      const instance = this.std.getOptional(manager);
      if (instance)
        instance.specs.push(this.std.get(tag.identifier), this.std.get(reference.identifier));
    }
  }
  host.editor.registerView(
    ["page", "edgeless", "mobile-page", "mobile-edgeless", "preview-page", "preview-edgeless"],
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
  highlights = highlightTags(ctx);
  for (const editor of editors) highlights?.attach(editor);
  index = ctx.plugins.exports<BlockIndex>("ir.abnoos.block-index");
  const refresh = () => views.forEach((fn) => fn());
  const sub: Disposable = index.onDidChange(refresh);
  annotation = async (docId, block, anchor) => {
    const api = ctx.plugins.exports<Annotations>("ir.abnoos.annotations");
    return (await api.resolve(docId, block, anchor)) ?? `((${block}#${anchor}))`;
  };
  ctx.onDispose(() => {
    highlights = undefined;
    sub.dispose();
    index = undefined;
    annotation = undefined;
    views.clear();
    editors.clear();
  });
  refresh();
  function edit(doc: DocHandle, write: (store: Editor["store"]) => void) {
    // A prompt or index lookup can outlive the document that opened it.
    if (ctx.workspaces.current?.activeDocId !== doc.id) throw Error("Document changed");
    const editor = [...editors].find((e) => e.isConnected && e.store.id === doc.id);
    if (!editor || editor.store.readonly) throw Error("Open an editable document");
    // The host checks the original workspace and current write permission.
    // Nested BlockSuite transactions inherit this outer transaction's origin.
    doc.transact(() => write(editor.store));
  }
  function insert(doc: DocHandle, flavour: string, expression: string, text: string) {
    edit(doc, (store) => {
      const note = store.getModelsByFlavour("affine:note")[0];
      if (!note) throw Error("No note in this document");
      // Yjs batches changes but does not roll back a thrown exception. Check
      // both relationships before creating the readable stock fallback.
      store.schema.validate("affine:paragraph", "affine:note", [flavour]);
      const fallback = new Text(text || `((${expression}))`);
      const child = { expression, text: new Text(text) };
      const parent = store.addBlock("affine:paragraph", { text: fallback }, note.id);
      store.addBlock(flavour, child, parent);
    });
  }
  ctx.commands.register("linked.query", async () => {
    const doc = await active(ctx);
    const sql = await ctx.ui.input("SQL query", "SELECT text FROM blocks LIMIT 10");
    if (!sql) return;
    await index?.query(sql);
    insert(doc, query, sql, "Query: " + sql);
  });
  ctx.commands.register("linked.embed", async () => {
    const doc = await active(ctx);
    const id = (await ctx.ui.input("Block ID"))?.trim().replace(/^\(\(|\)\)$/g, "");
    if (id) insert(doc, embed, id, await lookup(id));
  });
  for (const tag of [true, false])
    ctx.commands.register(tag ? "linked.tag" : "linked.ref", async () => {
      const doc = await active(ctx);
      const block = await choose(ctx, doc);
      if (!block) return;
      const target = (await ctx.ui.input(tag ? "Tag" : "Target block ID or annotation reference"))
        ?.trim()
        .replace(tag ? /^#/ : /^\(\(|\)\)$/g, "");
      if (!target) return;
      if (tag && !/^[\p{L}\p{M}\p{N}_/-]+$/u.test(target))
        throw Error("Use letters, numbers, underscores, slashes or hyphens in tags");
      edit(doc, (store) => {
        const text = store.getBlock(block.id)?.model.text;
        if (!text) throw Error("Choose a text block");
        text.insert(
          tag ? ` #${target}` : `((${target}))`,
          text.length,
          tag ? { linkedTag: target } : { linkedReference: target },
        );
      });
    });
}
