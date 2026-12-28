import {
  mountLit,
  type Disposable,
  type PluginContext,
  type SlotProps,
} from "@hashieh-ext/api";
import { html, LitElement } from "lit";

type Props = SlotProps["doc.sidebar"] & { ctx: PluginContext };

/** The lines of the note beside the panel. */
class Lines extends LitElement {
  static override properties = {
    ctx: { attribute: false },
    docId: {},
    workspaceId: {},
    lines: { state: true },
  };
  declare ctx: PluginContext;
  declare docId: string;
  declare workspaceId: string;
  declare lines: string[];
  private watch?: Disposable;

  // Without a shadow root, style.css and the theme variables apply.
  protected override createRenderRoot() {
    return this;
  }

  override willUpdate(changed: Map<string, unknown>) {
    if (!changed.has("docId") && !changed.has("workspaceId")) return;
    const { ctx, docId, workspaceId } = this;
    const ws = { id: workspaceId };
    const read = async () => {
      const blocks = await ctx.docs.readBlocks(ws, docId);
      // The user may have gone to another note meanwhile.
      if (blocks && docId === this.docId) {
        this.lines = blocks.flatMap((block) =>
          block.text ? [block.text] : [],
        );
      }
    };
    const update = () =>
      void read().catch((error) => ctx.log.warn("Cannot read the note", error));
    this.lines = [];
    this.watch?.dispose();
    this.watch = ctx.docs.onDidChange(ws, (event) => {
      if (event.docId === docId) update();
    });
    update();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.watch?.dispose();
    this.watch = undefined;
  }

  override render() {
    return html`<ol aria-label="Lines">
      ${this.lines.map((line) => html`<li>${line}</li>`)}
    </ol>`;
  }
}

export function activate(ctx: PluginContext) {
  // Pass the class. The host loads the plugin again after it was off, and a
  // fixed tag name can be defined only once.
  const mount = mountLit<Props>(Lines);
  ctx.ui.slots.register("doc.sidebar", (el, props) => {
    const view = mount(el, { ...props, ctx });
    return {
      update: (next) => view.update?.({ ...next, ctx }),
      dispose: () => view.dispose(),
    };
  });
}
