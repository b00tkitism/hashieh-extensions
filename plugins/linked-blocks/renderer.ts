import type {
  Block,
  ConfigureHost,
  CustomBlock,
  Disposable,
  DocHandle,
  InlineProps,
  PluginContext,
} from "@hashieh-ext/api";
import { html, render } from "lit";
import type { BlockIndex } from "../block-index/renderer";
import { tagMatches } from "../../shared/tags";
import { active, errorText } from "../../shared/ui";
import { locate, source, target } from "../../shared/blocks";
import { actionsCSS } from "../../shared/actions";
import { findBlock } from "./search";

const query = "ir.abnoos.linked:query",
  embed = "ir.abnoos.linked:transclusion";
let index: BlockIndex | undefined;
let jump: ((ref: string, doc?: string) => Promise<void>) | undefined;
const views = new Set<() => void>();
const annotations = "ir.abnoos.annotations";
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
function reference(el: HTMLElement, { fields }: InlineProps) {
  const ref = fields.linkedReference;
  const doc = fields.linkedDoc || undefined;
  const link = document.createElement("linked-inline-reference");
  let ticket = 0;
  const update = () => {
    const revision = ++ticket;
    lookup(ref, doc)
      .then((text) => {
        if (revision === ticket) {
          link.textContent = text || `((${ref}))`;
        }
      })
      .catch(console.error);
  };
  link.textContent = `((${ref}))`;
  link.tabIndex = 0;
  link.title = "Go to source";
  link.setAttribute("role", "link");
  link.onclick = (event) => {
    event.stopPropagation();
    void jump?.(ref, doc);
  };
  link.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      link.click();
    }
  };
  el.append(link);
  views.add(update);
  update();
  return {
    dispose() {
      ticket++;
      views.delete(update);
      link.remove();
    },
  };
}
class LiveBlock {
  constructor(
    private readonly el: HTMLElement,
    protected readonly model: CustomBlock,
  ) {}
  private output = "";
  private rows: Awaited<ReturnType<BlockIndex["tagged"]>> = [];
  private ticket = 0;
  private refresh = () => {
    const ticket = ++this.ticket;
    this.compute()
      .then((text) => {
        if (ticket === this.ticket) {
          this.output = text;
          render(this.renderBlock(), this.el);
        }
      })
      .catch((err) => {
        if (ticket !== this.ticket) {
          return;
        }
        this.output = errorText(err);
        render(this.renderBlock(), this.el);
      });
  };
  async compute() {
    const tag = String(this.model.props.expression).match(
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
  mount() {
    views.add(this.refresh);
    render(this.renderBlock(), this.el);
    this.refresh();
    return this;
  }
  dispose() {
    this.ticket++;
    views.delete(this.refresh);
    render(null, this.el);
  }
  renderBlock() {
    if (this.model.flavour === query && this.output.startsWith("#")) {
      return html`<div class="hsh-live" contenteditable="false">
        <strong dir="auto">${this.output}</strong>
        ${this.rows.length
          ? this.rows.map(
              (row) =>
                html`<button
                  type="button"
                  class="hsh-action hsh-nav"
                  @click=${() => jump?.(row.id, row.doc)}
                >
                  <span dir="auto">${row.text}</span>
                </button>`,
            )
          : html`<span> No tagged blocks yet</span>`}
      </div>`;
    }
    return html`<pre style="white-space:pre-wrap">
${this.output || this.model.text}</pre
    >`;
  }
}
class Transclusion extends LiveBlock {
  private readonly openSource = () => {
    const { expression, sourceDoc } = this.model.props;
    void jump?.(String(expression), String(sourceDoc) || undefined);
  };
  override renderBlock() {
    return html`<div
      class="hsh-synced"
      dir="auto"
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
    return render(
      String(this.model.props.expression),
      0,
      String(this.model.props.sourceDoc || "") || undefined,
    );
  }
}
export function configure(host: ConfigureHost) {
  for (const [flavour, View] of [
    [query, LiveBlock],
    [embed, Transclusion],
  ] as const) {
    host.registerBlock({
      flavour,
      version: 1,
      defaults: { expression: "", sourceDoc: "" },
      mount: (el, block) => new View(el, block).mount(),
    });
  }
  host.registerInline({ name: "linkedTag", mark: "hashieh-tag" });
  host.registerInline({
    name: "linkedReference",
    fields: ["linkedDoc"],
    prefix: "((",
    suffix: "))",
    mount: reference,
  });
}
export function activate(ctx: PluginContext) {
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
    linked-inline-reference { unicode-bidi:plaintext; cursor:pointer; color:var(--affine-primary-color,#1e96eb); text-decoration:underline;
      text-underline-offset:3px; text-decoration-color:var(--affine-divider-color,#8886) }
    .hsh-synced { cursor:pointer; padding-block:6px; padding-inline:0 10px; border-radius:6px; position:relative }
    .hsh-synced:focus-visible { outline:2px solid var(--affine-primary-color,#1e96eb) }
    .hsh-synced:is(:hover,:focus-visible)::after { content:"↗"; position:absolute; inset-inline-end:6px; top:4px; color:var(--affine-v2-text-secondary,#777) }
    linked-inline-reference { border-radius:4px; text-decoration-thickness:1px }
    .hsh-synced:hover, linked-inline-reference:hover { background:var(--affine-hover-color,#8881) }
    .hsh-live { max-height:40vh; overflow:auto; margin:4px 0 10px; border:1px solid var(--affine-border-color,#aaa5); border-radius:8px }
    .hsh-live { padding:8px; font-size:14px; overflow-wrap:anywhere }
    .hsh-live strong { display:block; padding:3px 6px 9px; margin-bottom:4px; border-bottom:1px solid var(--affine-border-color,#aaa5); color:var(--affine-primary-color,#1e96eb); font-weight:500 }
    .hsh-synced pre { font:inherit; border-inline-start:3px solid var(--affine-primary-color,#1e96eb); padding-inline-start:12px; margin:4px 0 }
    mark.hashieh-tag { color:inherit; background:none }
    @supports not selector(::highlight(example)) {
      mark.hashieh-tag { color:var(--affine-v2-text-highlight-fg-blue,#003c67); background:var(--affine-v2-text-highlight-bg-blue,#daf0ff) }
    }
  `,
  );
  ctx.ui.decorateText({
    *ranges(text, line) {
      // Apps before "editor-input" do not say what the line belongs to.
      if (line?.flavour === "affine:code") {
        return;
      }
      for (const match of tagMatches(text)) {
        const end = match.index + match[0].length;
        yield { start: end - match[1].length - 1, end };
      }
    },
    click(text) {
      if (ctx.commands.has("workbench.tags")) {
        void ctx.commands
          .execute("workbench.tags", text.slice(1))
          .catch(ctx.log.error);
      }
    },
  });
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
  const refreshSoon = () => {
    if (!views.size || timer !== undefined) {
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      refresh();
    }, 120);
  };
  const sub: Disposable = index.onDidChange(refreshSoon);
  annotation = async (docId, block, anchor) => {
    const fallback = `((${block}#${anchor}))`;
    if (ctx.plugins.status(annotations).status !== "available") {
      return fallback;
    }
    try {
      return (
        (await ctx.plugins.call<string>(
          annotations,
          "resolve",
          docId,
          block,
          anchor,
        )) || fallback
      );
    } catch (error) {
      if (
        !ctx.signal.aborted &&
        ctx.plugins.status(annotations).status === "available"
      ) {
        ctx.log.warn("PDF reference unavailable", error);
      }
      return fallback;
    }
  };
  ctx.plugins.onDidChange(annotations, refresh);
  // Block index reads a changed note again first, which takes longer.
  if (ctx.env.supports("plugin-services")) {
    ctx.plugins.on(annotations, "labels", refreshSoon);
  }
  ctx.onDispose(() => {
    sub.dispose();
    index = undefined;
    annotation = undefined;
    jump = undefined;
    clearTimeout(timer);
    views.clear();
  });
  refresh();
  function edit(doc: DocHandle, write: () => void) {
    // A prompt or index lookup can outlive the document that opened it.
    if (ctx.workspaces.current?.activeDocId !== doc.id) {
      throw Error("Document changed");
    }
    if (!doc.canWrite) {
      throw Error("Open an editable document");
    }
    doc.transact(write);
  }
  function insert(
    doc: DocHandle,
    flavour: string,
    expression: string,
    text: string,
    after?: string,
    sourceDoc = "",
  ) {
    edit(doc, () => {
      doc.insertCustomBlock(
        { flavour, text, props: { expression, sourceDoc } },
        after,
      );
    });
  }
  ctx.commands.register("linked.copy", async (arg) => {
    const at = target(ctx, arg);
    const block = await source(ctx, await active(ctx), at, true);
    if (!block) {
      return;
    }
    await ctx.clipboard.writeText(`((${block.id}))`);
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
      edit(doc, () => {
        const text = doc.block(block.id)?.text;
        if (typeof text !== "string") {
          throw Error("Choose a text block");
        }
        doc.insertInline(
          block.id,
          atCaret
            ? Math.min(at.offset + at.selected.length, text.length)
            : text.length,
          tag ? `${text.length ? " " : ""}#${value}` : `((${value}))`,
          tag
            ? { linkedTag: value }
            : { linkedReference: value, linkedDoc: link!.row.doc },
        );
      });
    });
  }
}
