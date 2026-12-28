import type {
  ConfigureHost,
  Disposable,
  MountedView,
} from "@hashieh-ext/api";

// What has to exist before a note opens: new kinds of blocks, text tokens,
// link previews, file viewers and database columns and views. configure() in
// renderer.ts registers each of them.
export const CARD = "org.affine.showcase:card";
export const BOARD = "org.affine.showcase:board";
export const STARS = "ext:org.affine.showcase:stars";
export const GALLERY = "ext:org.affine.showcase:gallery";

/** What a card view had when it was last drawn, for the demo that asks. */
export const seen = {
  card: "",
  chip: "",
  viewer: "",
  cell: "",
  view: "",
};

function text<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement,
  tag: K,
  value = "",
) {
  const node = parent.appendChild(document.createElement(tag));
  node.textContent = value;
  return node;
}

const gone = (...nodes: Element[]) => ({
  dispose: () => nodes.forEach((node) => node.remove()),
});

export function registerCard(host: ConfigureHost) {
  host.registerBlock<{ title: string; count: number }>({
    flavour: CARD,
    version: 1,
    label: "Showcase card",
    children: true,
    editableText: true,
    defaults: { title: "Card", count: 0 },
    // An older name of a field stays readable.
    storage: {
      defaults: { name: "Card", clicks: 0 },
      decode: (stored) => ({
        title: String(stored.name),
        count: Number(stored.clicks),
      }),
      encode: (current) => ({ name: current.title, clicks: current.count }),
    },
    export: {
      markdown: (block) =>
        "```showcase\n" + block.props.title + "\n```",
      html: (block) => `<p><strong>${block.props.title}</strong></p>`,
    },
    import: {
      fence: "showcase",
      parse: (source) => ({
        flavour: CARD,
        text: source,
        props: { title: source.trim(), count: 0 },
      }),
    },
    mount(el, props) {
      const box = text(el, "div");
      box.dataset.showcaseCard = props.id;
      const title = text(box, "strong");
      title.dir = "auto"; // the direction of its first letter
      const about = text(box, "small");
      const line = box.appendChild(document.createElement("div"));
      const lines = box.appendChild(document.createElement("div"));
      const slots: Disposable[] = [
        props.renderText(line),
        props.renderChildren(lines),
      ];
      const draw = (next: typeof props) => {
        title.textContent = `${next.props.title} (${next.props.count}) `;
        about.textContent = [
          next.readonly ? "read only" : "editable",
          next.selected ? "selected" : "",
          next.onCanvas ? "on the canvas" : "",
          `in note ${next.docId}`,
        ]
          .filter(Boolean)
          .join(", ");
        seen.card = `card ${next.id}: ${about.textContent}`;
      };
      draw(props);
      const view: MountedView<typeof props> = {
        update: draw,
        dispose() {
          slots.forEach((slot) => slot.dispose());
          box.remove();
        },
      };
      return view;
    },
  });
  host.registerBlock<{ label: string }>({
    flavour: BOARD,
    version: 1,
    defaults: { label: "Board" },
    canvas: {
      minSize: [120, 60],
      resize: "aspect",
      connectable: true,
      renderStatic: (block, [width, height]) =>
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="#7aa7ff"/></svg>`,
    },
    mount(el, { props }) {
      const box = text(el, "div", props.label);
      box.style.height = "100%";
      return gone(box);
    },
  });
}

export function registerInlineText(host: ConfigureHost) {
  host.registerInline({ name: "showcaseHighlight", mark: "ba-show-marked" });
  host.registerInline({
    name: "showcaseChip",
    fields: ["showcaseTone"],
    prefix: "((",
    suffix: "))",
    mount(el, props) {
      const chip = text(el, "button");
      const draw = (next: typeof props) => {
        const at = next.range();
        chip.textContent = `${next.fields.showcaseChip} ${next.fields.showcaseTone}`;
        seen.chip = `chip in block ${next.blockId} of note ${next.docId}${at ? ` at ${at.start}, ${at.length} letters` : ""}, ${next.readonly ? "read only" : "editable"}`;
      };
      draw(props);
      return { update: draw, ...gone(chip) };
    },
  });
}

export function registerViews(host: ConfigureHost) {
  host.registerEmbed({
    name: "showcase-video",
    match: (url) => url.startsWith("https://example.com/showcase"),
    src: (url) => url,
    allow: ["fullscreen", "clipboard-write"],
    width: 480,
    height: 270,
  });
  host.registerFileViewer({
    name: "showcase-file",
    maxBytes: 64 * 1024,
    extensions: ["showcase"],
    mimeTypes: ["application/x-showcase"],
    mount(el, props) {
      const view = text(el, "pre", `${props.name}: reading`);
      void props.file.text().then((body) => {
        if (!props.signal.aborted) {
          view.textContent = `${props.name}: ${body}`;
          seen.viewer = `viewer for ${props.name} in block ${props.blockId} of note ${props.docId}`;
        }
      });
      return gone(view);
    },
  });
}

export function registerDatabaseParts(host: ConfigureHost) {
  host.registerDatabaseColumn<number>({
    type: STARS,
    name: "Stars",
    icon: "M12 3l3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z",
    defaultValue: 0,
    toText: String,
    fromText: (value) => (/^[0-5]$/.test(value) ? Number(value) : undefined),
    mountCell(el, props) {
      const cell = text(el, "span");
      const draw = (next: typeof props) => {
        cell.textContent =
          next.value === null ? next.text : "*".repeat(next.value);
        seen.cell = `cell of row ${next.rowId}, column ${next.columnId}, block ${next.blockId}, note ${next.docId}, ${next.readonly ? "read only" : "editable"}`;
      };
      draw(props);
      return { update: draw, ...gone(cell) };
    },
    mountEditor(el, props) {
      const five = text(el, "button", "Give five stars");
      five.onclick = () => {
        props.setValue(5);
        props.close();
      };
      return gone(five);
    },
  });
  host.registerDatabaseView({
    type: GALLERY,
    name: "Showcase gallery",
    icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
    mount(el, props) {
      const list = text(el, "div");
      const draw = (next: typeof props) => {
        list.replaceChildren();
        seen.view = `view ${next.viewId} of block ${next.blockId} in note ${next.docId}: ${next.columns.length} columns, ${next.readonly ? "read only" : "editable"}`;
        for (const row of next.rows) {
          const card = text(list, "button", row.title);
          card.onclick = () => next.openRow(row.id);
        }
        const add = text(list, "button", "Add a row");
        add.disabled = next.readonly;
        add.onclick = () => next.transact((database) => database.insertRow());
      };
      draw(props);
      return { update: draw, ...gone(list) };
    },
  });
}

export function registerAll(host: ConfigureHost) {
  registerCard(host);
  registerInlineText(host);
  registerViews(host);
  registerDatabaseParts(host);
}
