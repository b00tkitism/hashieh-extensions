// The internals tier: a block with a schema of its own, drawn by a Lit element
// that AFFiNE's editor treats like one of its blocks, and a service of its own
// that reads AFFiNE's services. It follows AFFiNE, so
// affine-plugin.json names the versions in engines.affine. Prefer
// registerBlock of the stable tier where it is enough: a block made with it
// survives AFFiNE updates, and clients without the plugin show it better.
import { defineElement, type Selection } from "@hashieh-ext/api";
import type {
  DocsService,
  InternalsConfigureHost,
  InternalsContext,
  TagService,
} from "@hashieh-ext/internals";
import {
  BlockComponent,
  BlockViewExtension,
  LifeCycleWatcher,
  type BlockStdScope,
} from "@blocksuite/affine/std";
import {
  defineBlockSchema,
  type BlockModel,
  type Text,
} from "@blocksuite/affine/store";
import { Service } from "@toeverything/infra";
import { html, literal, unsafeStatic } from "lit/static-html.js";

const FLAVOUR = "org.example.meter:meter";
type MeterProps = { text: Text; value: number };

const schema = defineBlockSchema({
  flavour: FLAVOUR,
  metadata: {
    version: 1,
    role: "content",
    parent: ["affine:note"],
    children: [],
  },
  // Every block needs a text: clients without the plugin show it.
  props: (internal) => ({ text: internal.Text("Meter: 0"), value: 0 }),
});

class Meter extends BlockComponent<BlockModel<MeterProps>> {
  override renderBlock() {
    const { value } = this.model.props;
    return html`<div contenteditable="false">
      <button
        type="button"
        data-meter
        aria-label="Meter at ${value} of 10. Add one."
        ?disabled=${this.store.readonly}
        @click=${() => this.add()}
      >
        <meter min="0" max="10" value=${value}></meter> ${value}
      </button>
    </div>`;
  }

  private add() {
    const value = (this.model.props.value + 1) % 11;
    const { text } = this.model.props;
    // One Undo step for the value and the text that stands in for it.
    this.store.captureSync();
    this.store.transact(() => {
      this.store.updateBlock(this.model, { value });
      text.replace(0, text.length, `Meter: ${value}`);
    });
  }
}

/** The editors that are open. Lets the command write into one of them. */
const editors = new Set<BlockStdScope>();
class Editors extends LifeCycleWatcher {
  static override key = "org.example.meter.editors";
  override mounted() {
    editors.add(this.std);
  }
  override unmounted() {
    editors.delete(this.std);
  }
}

// AFFiNE makes one for each workspace, when something first asks for it. These
// services skip the capability checks of the stable API, which would ask for
// workspace.read here. So this one only reads.
class Tally extends Service {
  constructor(
    private readonly docs: DocsService,
    private readonly tags: TagService,
  ) {
    super();
  }

  describe() {
    if (!this.docs.list.isReady$.value) {
      return "The notes are still loading";
    }
    const notes = this.docs.list.nonTrashDocsIds$.value.length;
    return `Notes: ${notes}, tags: ${this.tags.tagList.tags$.value.length}`;
  }
}

// Schemas, views and services are registered here, before the app renders.
export function configure(host: InternalsConfigureHost) {
  const { framework, services } = host;
  framework.configure((draft) => {
    draft
      .scope(framework.scopes.WorkspaceScope)
      .service(Tally, [services.DocsService, services.TagService]);
  });
  host.editor.registerSchema(schema);
  // A tag name that survives turning the plugin off and on.
  const tag = unsafeStatic(defineElement(Meter));
  host.editor.registerView(
    ["page", "edgeless", "mobile-page", "mobile-edgeless"],
    () => [BlockViewExtension(FLAVOUR, literal`${tag}`), Editors],
  );
  host.editor.registerView(["preview-page", "preview-edgeless"], () =>
    BlockViewExtension(FLAVOUR, literal`${tag}`),
  );
}

export function activate(ctx: InternalsContext) {
  ctx.commands.register("org.example.meter.count", () => {
    // Throws "unavailable" while no workspace is open. Ask each time: another
    // workspace has another one.
    ctx.ui.notify(ctx.framework.get(Tally).describe());
  });
  ctx.commands.register("org.example.meter.insert", (arg) => {
    const at = arg as Selection | undefined;
    const std = [...editors].find((item) => item.store.id === at?.doc);
    // The schema allows the meter in a note alone. A caret in a list or another
    // nested line puts it after that whole part of the note.
    let block = std && at && std.store.getBlock(at.id)?.model;
    let parent = block && std?.store.getParent(block);
    while (std && parent && parent.flavour !== "affine:note") {
      block = parent;
      parent = std.store.getParent(parent);
    }
    if (!std || !block || !parent) {
      ctx.ui.notify("Open a note and put the caret where the meter goes");
      return;
    }
    std.store.captureSync();
    const index = parent.children.indexOf(block) + 1;
    std.store.addBlock(FLAVOUR, {}, parent, index);
  });
}
