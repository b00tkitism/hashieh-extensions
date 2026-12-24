import type { Mount, PluginContext, ViewProps } from "@affine-ext/api";

import { areas } from "./areas";
import type { Demo } from "./common";
import { exceptions } from "./exceptions";
import {
  cleanUp,
  markOf,
  painters,
  runDemo,
  shownBy,
  type Status,
} from "./runner";

const labels: Record<Status, string> = {
  worked: "Worked",
  failed: "Failed",
  cannot: "Cannot run here",
};

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  text = "",
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

let current: ViewProps | undefined;
/** What the panel's page was given, for the demo that uses it. */
export const home = () => current;

/** Areas that stay open when the panel is shown again. */
const opened = new Set<string>();

function entry(ctx: PluginContext, demo: Demo) {
  const item = element("li", "ba-show-item");
  item.dataset.demo = demo.id;
  const head = element("div", "ba-show-head");
  const title = element("strong", "", demo.title);
  const badge = element("span", "ba-show-mark");
  const paint = (status?: Status) => {
    badge.textContent = status ? labels[status] : "Not tried";
    badge.dataset.status = status ?? "none";
  };
  paint(markOf(ctx, demo.id));
  painters.set(demo.id, paint);
  // A demo that shows a note leaves this page; its result is kept.
  const out = shownBy(demo.id) ?? element("div", "ba-show-out");
  out.setAttribute("role", "status");
  const button = ctx.ui.controls.button("Try it", {
    onClick: async () => {
      button.disabled = true;
      badge.textContent = "Running";
      badge.dataset.status = "running";
      try {
        await runDemo(ctx, demo.id, out);
      } finally {
        button.disabled = false;
      }
    },
  });
  button.setAttribute("aria-label", `Try it: ${demo.title}`);
  head.append(title, badge, button);
  item.append(head, element("p", "", demo.sentence), out);
  return item;
}

export function mountPanel(ctx: PluginContext): Mount<ViewProps> {
  return (el, props) => {
    const { view } = (current = props);
    view.setTitle("SDK showcase");
    const root = element("div", "ba-show");
    const search = ctx.ui.controls.field("Search features", {
      type: "search",
      placeholder: "Search features",
    });
    const result = element("p", "ba-show-summary");
    result.setAttribute("role", "status");
    const clean = ctx.ui.controls.button("Clean up everything", {
      kind: "danger",
      onClick: async () => {
        result.textContent = await cleanUp(ctx);
        draw();
      },
    });
    const bar = element("div", "ba-show-bar");
    bar.append(search.closest("label") ?? search, clean);
    const list = element("div");
    root.append(
      element("h1", "", "SDK showcase"),
      element(
        "p",
        "",
        "Every feature that a plugin can use. Press Try it to see it happen. Changes go into a note that the showcase makes for itself.",
      ),
      bar,
      result,
      list,
    );

    const draw = () => {
      const query = search.value.trim().toLowerCase();
      list.replaceChildren();
      for (const area of areas) {
        const demos = area.demos.filter((demo) =>
          `${area.title} ${demo.title} ${demo.sentence} ${demo.covers.join(" ")}`
            .toLowerCase()
            .includes(query),
        );
        if (!demos.length) {
          continue;
        }
        const section = element("details", "ba-show-area");
        section.dataset.area = area.id;
        const summary = element("summary", "", `${area.title} (${demos.length})`);
        const items = element("ul");
        section.append(summary, items);
        // Entries are built when an area is opened, so the panel opens fast.
        const fill = () => {
          if (section.open) {
            opened.add(area.id);
          } else {
            opened.delete(area.id);
          }
          if (section.open && !items.childElementCount) {
            items.append(...demos.map((demo) => entry(ctx, demo)));
          }
        };
        section.addEventListener("toggle", fill);
        section.open = query !== "" || opened.has(area.id);
        fill();
        list.append(section);
      }
      if (!list.childElementCount) {
        list.append(element("p", "", "Nothing matches."));
      }
      const other = element("details", "ba-show-area");
      const items = element("ul");
      for (const [name, reason] of Object.entries(exceptions)) {
        items.append(element("li", "", `${name}: ${reason}`));
      }
      if (items.childElementCount) {
        other.append(
          element("summary", "", "Not shown by a button, and why"),
          items,
        );
        list.append(other);
      }
    };
    search.addEventListener("input", draw);
    draw();
    el.append(root);
    return { dispose: () => root.remove() };
  };
}
