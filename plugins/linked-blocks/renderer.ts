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
import type { Block, Disposable, DocHandle } from "@affine-ext/api";
import { literal } from "lit/static-html.js";
import { html } from "lit";
import { z } from "zod";
import type { BlockIndex } from "../block-index/renderer";
import type { Annotations } from "../annotations/renderer";
import { active } from "../../shared/ui";
import { locate, source, target } from "../../shared/blocks";
import { actionsCSS } from "../../shared/actions";
import { findBlock } from "./search";
import { highlightTags } from "./highlights";

const query = "ir.abnoos.linked:query",
  embed = "ir.abnoos.linked:transclusion";
let index: BlockIndex | undefined;
let jump: ((ref: string, doc?: string) => Promise<void>) | undefined;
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
async function lookup(id: string, doc?: string) {
  if (!index) {
    return "";
  }
  const [block, anchor] = id.split("#");
  const row = await index.get(block, doc);
  if (!row) {
    return `((${id}))`;
  }
  if (anchor && annotation) {
    return annotation(String(row.doc), block, anchor);
  }
  return String(row.text);
}
let annotation:
  | ((doc: string, block: string, anchor: string) => Promise<string>)
  | undefined;
class Reference extends HTMLElement {
  private ticket = 0;
  static observedAttributes = ["data-ref", "data-doc"];
  attributeChangedCallback() {
    if (this.isConnected) {
      this.update();
    }
  }
  private update = () => {
    const ref = this.getAttribute("data-ref") ?? "";
    const ticket = ++this.ticket;
    lookup(ref, this.dataset.doc || undefined)
      .then((text) => {
        if (ticket === this.ticket) {
          this.textContent = text || `((${ref}))`;
        }
      })
      .catch(console.error);
  };
  connectedCallback() {
    this.tabIndex = 0;
    this.title = "Go to source";
    this.setAttribute("role", "link");
    this.onclick = (e) => {
      e.stopPropagation();
      void jump?.(this.dataset.ref ?? "", this.dataset.doc);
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
  linkedDoc?: string;
};
class LiveBlock extends BlockComponent<
  BlockModel<{ expression: string; text: Text; sourceDoc?: string }>
> {
  private output = "";
  private rows: Awaited<ReturnType<BlockIndex["tagged"]>> = [];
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
        if (ticket !== this.ticket) {
          return;
        }
        this.output = String(err);
        this.requestUpdate();
      });
  };
  async compute() {
    const tag = this.model.props.expression.match(
      /^#([\p{L}\p{M}\p{N}_/-]+)$/u,
    )?.[1];
    // Historical query blocks retain their original fallback. Never execute
    // expressions read from a document.
    if (!tag || !index) {
      return "";
    }
    const ticket = this.ticket;
    const rows = await index.tagged(tag, 12);
    if (ticket === this.ticket) {
      this.rows = rows;
    }
    return "#" + tag;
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
    if (this.model.flavour === query && this.output.startsWith("#")) {
      return html`<div class="hsh-live" contenteditable="false">
        <strong>${this.output}</strong>
        ${this.rows.length
          ? this.rows.map(
              (row) =>
                html`<button
                  type="button"
                  class="hsh-action hsh-nav"
                  @click=${() => jump?.(row.id, row.doc)}
                >
                  ${row.text}
                </button>`,
            )
          : html`<span> No tagged blocks yet</span>`}
      </div>`;
    }
    return html`<pre style="white-space:pre-wrap">
${this.output || this.model.props.text.toString()}</pre
    >`;
  }
}
class Transclusion extends LiveBlock {
  private readonly openSource = () => {
    const { expression, sourceDoc } = this.model.props;
    void jump?.(expression, sourceDoc);
  };
  override renderBlock() {
    return html`<div
      class="hsh-synced"
      role="link"
      tabindex="0"
      title="Go to source"
      @click=${this.openSource}
      @keydown=${(e: KeyboardEvent) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.openSource();
        }
      }}
    >
      ${super.renderBlock()}
    </div>`;
  }
  override async compute() {
    const visited = new Set<string>();
    let remaining = 500;
    async function render(
      id: string,
      depth: number,
      doc?: string,
      local?: Map<string, Block>,
    ): Promise<string> {
      if (!index || depth > 32 || remaining <= 0) {
        return "";
      }
      remaining--;
      const source = local ? undefined : await index.get(id, doc);
      const row = local ? local.get(id) : source;
      doc = source?.doc ?? doc;
      const key = JSON.stringify([doc, id]);
      if (!row || visited.has(key)) {
        return "";
      }
      visited.add(key);
      const { children, props } = row;
      if (row.flavour === embed && typeof props.expression === "string") {
        return render(
          props.expression,
          depth + 1,
          typeof props.sourceDoc === "string" ? props.sourceDoc : undefined,
        );
      }
      // Share a single snapshot across a closed note's descendants.
      if (children.length && source) {
        const blocks = await index.blocks(source.doc);
        local = new Map(blocks?.map((block) => [block.id, block]));
      }
      return [
        "  ".repeat(depth) + (row.text || props.name || `[${row.flavour}]`),
        ...(await Promise.all(
          children
            .slice(0, remaining)
            .map((k) => render(k, depth + 1, doc, local)),
        )),
      ].join("\n");
    }
    return render(this.model.props.expression, 0, this.model.props.sourceDoc);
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
  for (const flavour of [query, embed]) {
    host.editor.registerSchema(
      defineBlockSchema({
        flavour,
        metadata: { version: 1, role: "content", children: [] },
        props: (internal) => ({
          expression: "",
          text: internal.Text(""),
          sourceDoc: "",
        }),
      }),
    );
  }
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
    schema: z.object({
      linkedReference: z.string().optional(),
      linkedDoc: z.string().optional(),
    }),
    match: (d) =>
      !!d.attributes?.linkedReference &&
      d.insert.includes(`((${d.attributes.linkedReference}))`),
    // BlockSuite computes offsets from v-text, not from the visible link
    // label. Keep the original token's UTF-16 length and empty caret stops
    // on either side, including when the link is the whole paragraph.
    renderer: ({ delta }) => {
      // Typing next to a reference can extend its attributes. Render the
      // surrounding text normally, even when Yjs merges identical links.
      const ref = delta.attributes?.linkedReference;
      const token = `((${ref}))`;
      return html`${delta.insert
        .split(token)
        .map(
          (insert, i) =>
            html`${i
              ? html`<span contenteditable="false"
                  ><linked-inline-reference
                    data-ref=${ref}
                    data-doc=${delta.attributes?.linkedDoc ?? ""}
                  ></linked-inline-reference
                  ><v-text hidden .str=${token}></v-text
                ></span>`
              : null}${insert
              ? html`<affine-text .delta=${{ ...delta, insert }}></affine-text>`
              : html`<v-text></v-text>`}`,
        )}`;
    },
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
        for (const e of editors) {
          if (e === this.editor) {
            editors.delete(e);
          }
        }
      }
      this.editor = undefined;
    }
    override created() {
      const instance = this.std.getOptional(manager);
      if (instance) {
        instance.specs.push(
          this.std.get(tag.identifier),
          this.std.get(reference.identifier),
        );
      }
    }
  }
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
  for (const [command, label] of [
    ["linked.copy", "Copy reference"],
    ["linked.embed", "Embed block"],
    ["linked.ref", "Reference"],
  ] as const) {
    ctx.commands.present(command, (_, surface) =>
      surface === "mobile" ? label : undefined,
    );
  }
  ctx.ui.injectStyle(
    actionsCSS +
      `
    linked-inline-reference { cursor:pointer; color:var(--affine-primary-color,#1e96eb); text-decoration:underline;
      text-underline-offset:3px; text-decoration-color:var(--affine-divider-color,#8886) }
    .hsh-synced { cursor:pointer; padding:6px 10px 6px 0; border-radius:6px; position:relative }
    .hsh-synced:focus-visible { outline:2px solid var(--affine-primary-color,#1e96eb) }
    .hsh-synced:is(:hover,:focus-visible)::after { content:"↗"; position:absolute; inset-inline-end:6px; top:4px; color:var(--affine-v2-text-secondary,#777) }
    linked-inline-reference { border-radius:4px; text-decoration-thickness:1px }
    .hsh-synced:hover, linked-inline-reference:hover { background:var(--affine-hover-color,#8881) }
    .hsh-live { max-height:40vh; overflow:auto; margin:4px 0 10px; border:1px solid var(--affine-border-color,#aaa5); border-radius:8px }
    .hsh-live { padding:8px; font-size:14px; overflow-wrap:anywhere }
    .hsh-live strong { display:block; padding:3px 6px 9px; margin-bottom:4px; border-bottom:1px solid var(--affine-border-color,#aaa5); color:var(--affine-primary-color,#1e96eb); font-weight:500 }
    .affine-paragraph-rich-text-wrapper:has(+ .affine-block-children-container > [data-hsh-fallback]) { display:none }
    .affine-block-children-container:has(> [data-hsh-fallback]) { padding-inline-start:0 !important }
    linked-transclusion pre { font:inherit; border-inline-start:3px solid var(--affine-primary-color,#1e96eb); padding-inline-start:12px; margin:4px 0 }
  `,
  );
  highlights = highlightTags(ctx);
  for (const editor of editors) {
    highlights?.attach(editor);
  }
  index = ctx.plugins.exports<BlockIndex>("ir.abnoos.block-index");
  let navigation = 0;
  const cancelNavigation = () => {
    navigation++;
  };
  ctx.workspaces.onDidClose(cancelNavigation);
  ctx.docs.onDidChangeActive(cancelNavigation);
  jump = async (ref, doc) => {
    const workspace = ctx.workspaces.current;
    if (!workspace || !index) {
      return;
    }
    const id = ref.split("#")[0];
    // A cold read may finish after a later click or a workspace reopen.
    const ticket = ++navigation;
    const stale = () => {
      if (ctx.signal.aborted || navigation !== ticket) {
        return true;
      }
      const current = ctx.workspaces.current;
      return (
        current?.id !== workspace.id ||
        current.activeDocId !== workspace.activeDocId
      );
    };
    try {
      const row = await index.get(id, doc);
      if (stale()) {
        return;
      }
      if (row) {
        locate(ctx, row.doc, id);
      } else {
        ctx.ui.notify("Source no longer available");
      }
    } catch (error) {
      if (!stale()) {
        ctx.log.warn("Could not open linked block", error);
        ctx.ui.notify("Could not open the source block");
      }
    }
  };
  const refresh = () => views.forEach((fn) => fn());
  let timer: ReturnType<typeof setTimeout> | undefined;
  const sub: Disposable = index.onDidChange(() => {
    if (!views.size || timer !== undefined) {
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      refresh();
    }, 120);
  });
  annotation = async (docId, block, anchor) => {
    const api = ctx.plugins.exports<Annotations>("ir.abnoos.annotations");
    return (
      (await api.resolve(docId, block, anchor)) ?? `((${block}#${anchor}))`
    );
  };
  ctx.onDispose(() => {
    highlights = undefined;
    sub.dispose();
    index = undefined;
    annotation = undefined;
    jump = undefined;
    clearTimeout(timer);
    views.clear();
    editors.clear();
  });
  refresh();
  function edit(doc: DocHandle, write: (store: Editor["store"]) => void) {
    // A prompt or index lookup can outlive the document that opened it.
    if (ctx.workspaces.current?.activeDocId !== doc.id) {
      throw Error("Document changed");
    }
    const editor = [...editors].find(
      (e) => e.isConnected && e.store.id === doc.id,
    );
    if (!editor || editor.store.readonly) {
      throw Error("Open an editable document");
    }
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
    sourceDoc = "",
  ) {
    edit(doc, (store) => {
      const container = after ? store.getParent(after) : null;
      const note = container ?? store.getModelsByFlavour("affine:note")[0];
      if (!note) {
        throw Error("No note in this document");
      }
      if (after && !container) {
        throw Error("Source block removed");
      }
      // Yjs batches changes but does not roll back a thrown exception. Check
      // both relationships before creating the readable stock fallback.
      store.schema.validate(
        "affine:paragraph",
        container?.flavour ?? "affine:note",
        [flavour],
      );
      const fallback = new Text(text || `((${expression}))`);
      const child = { expression, text: new Text(text), sourceDoc };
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
    if (!block) {
      return;
    }
    await navigator.clipboard.writeText(`((${block.id}))`);
    ctx.ui.notify("Block reference copied");
  });
  ctx.commands.register("linked.collection", async (arg, initial) => {
    const at = target(ctx, arg);
    const doc = await active(ctx);
    const tag = (
      typeof initial === "string" ? initial : await ctx.ui.input("Tag")
    )
      ?.trim()
      .replace(/^#/, "");
    if (!tag) {
      return;
    }
    if (!/^[\p{L}\p{M}\p{N}_/-]+$/u.test(tag)) {
      throw Error("Enter a single tag");
    }
    insert(doc, query, "#" + tag, "Tagged blocks: " + tag, at?.id);
  });
  ctx.commands.register("linked.embed", async (arg) => {
    const at = target(ctx, arg);
    const doc = await active(ctx);
    const picked = await findBlock(ctx, index!, true, at?.id);
    if (picked) {
      const { ref, row } = picked;
      insert(doc, embed, ref, row.text || `((${ref}))`, at?.id, row.doc);
    }
  });
  for (const tag of [true, false]) {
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
      if (!block) {
        return;
      }
      const link = tag
        ? undefined
        : await findBlock(ctx, index!, false, block.id);
      const value = tag
        ? (await ctx.ui.input("Tag"))?.trim().replace(/^#/, "")
        : link?.ref;
      if (!value) {
        return;
      }
      if (tag && !/^[\p{L}\p{M}\p{N}_/-]+$/u.test(value)) {
        throw Error(
          "Use letters, numbers, underscores, slashes or hyphens in tags",
        );
      }
      const atCaret = !tag && at && at.id === block.id && at.offset >= 0;
      if (atCaret && doc.block(block.id)?.text !== block.text) {
        throw Error("The paragraph changed. Choose the insertion point again.");
      }
      edit(doc, (store) => {
        const text = store.getBlock(block.id)?.model.text;
        if (!text) {
          throw Error("Choose a text block");
        }
        text.insert(
          tag ? `${text.length ? " " : ""}#${value}` : `((${value}))`,
          atCaret
            ? Math.min(at.offset + at.selected.length, text.length)
            : text.length,
          tag
            ? { linkedTag: value }
            : { linkedReference: value, linkedDoc: link!.row.doc },
        );
      });
    });
  }
}
