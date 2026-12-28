// A page made with Lit, with an element of its own inside. defineElement gives
// each element a tag name that survives turning the plugin off and on.
import {
  defineElement,
  mountLit,
  type Disposable,
  type PluginContext,
  type ViewProps,
} from "@hashieh-ext/api";
import { LitElement } from "lit";
import { html, unsafeStatic } from "lit/static-html.js";

type Row = { id: string; name: string; notes: number };

class TagRow extends LitElement {
  static override properties = { name: {}, notes: { type: Number } };
  declare name: string;
  declare notes: number;

  protected override createRenderRoot() {
    return this;
  }

  override render() {
    return html`<span>${this.name}</span>
      <data value=${this.notes}>${this.notes}</data>`;
  }
}

class Overview extends LitElement {
  static override properties = {
    ctx: { attribute: false },
    workspaceId: {},
    rows: { state: true },
  };
  declare ctx: PluginContext;
  declare workspaceId: string;
  declare rows: Row[] | undefined;
  private watches: Disposable[] = [];
  private turn = 0;

  protected override createRenderRoot() {
    return this;
  }

  private async read() {
    const turn = ++this.turn;
    const { ctx } = this;
    const ws = { id: this.workspaceId };
    const tags = await ctx.tags.list(ws);
    const notes = ctx.docs.meta(ws);
    if (turn !== this.turn) return;
    this.rows = tags.map(({ id, name }) => ({
      id,
      name,
      notes: notes.filter((note) => note.tags.includes(id)).length,
    }));
  }

  override willUpdate(changed: Map<string, unknown>) {
    if (!changed.has("workspaceId")) return;
    this.stop();
    const ws = { id: this.workspaceId };
    const update = () =>
      void this.read().catch((error) =>
        this.ctx.log.warn("Cannot read the tags", error),
      );
    this.watches = [
      this.ctx.tags.onDidChange(ws, update),
      this.ctx.docs.onDidChange(ws, update),
    ];
    update();
  }

  private stop() {
    this.turn++;
    this.watches.splice(0).forEach((watch) => watch.dispose());
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.stop();
  }

  override render() {
    const row = unsafeStatic(defineElement(TagRow));
    if (!this.rows) return html`<p role="status">Reading</p>`;
    if (!this.rows.length) return html`<p role="status">No tags yet</p>`;
    return html`<ul>
      ${this.rows.map(
        ({ name, notes }) =>
          html`<li><${row} .name=${name} .notes=${notes}></${row}></li>`,
      )}
    </ul>`;
  }
}

export function activate(ctx: PluginContext) {
  const mount = mountLit<{ ctx: PluginContext; workspaceId: string }>(Overview);
  ctx.ui.views.register(
    "org.example.tags.overview",
    (el, { workspaceId }: ViewProps) => {
      const view = mount(el, { ctx, workspaceId });
      return {
        update: (next: ViewProps) =>
          view.update?.({ ctx, workspaceId: next.workspaceId }),
        dispose: () => view.dispose(),
      };
    },
  );
  ctx.commands.register("org.example.tags.open", () =>
    ctx.ui.views.open("org.example.tags.overview"),
  );
}
