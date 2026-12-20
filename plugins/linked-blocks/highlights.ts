import type { PluginContext } from "@affine-ext/api";
import { tagMatches } from "../block-index/tags";

const name = "hashieh-tags";
const colors = `
  color:var(--affine-v2-text-highlight-fg-blue,#003c67);
  background-color:var(--affine-v2-text-highlight-bg-blue,#daf0ff);
`;

// BlockSuite splits a line into several text nodes when it changes formatting.
// Highlight a range across those nodes without touching the model, undo stack,
// selection or the editor's contenteditable DOM.
function rangesFor(line: Element) {
  const nodes: { text: Text; start: number; end: number }[] = [];
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  let content = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (!text.length) continue;
    // On mobile even editable paragraphs live under a noneditable page root.
    // Only ignore inline embeds inside this line, never enclosing editor roots.
    const embed = text.parentElement?.closest(
      'linked-inline-reference,[contenteditable="false"]',
    );
    if (embed && line.contains(embed)) {
      content += "\uFFFC";
      continue;
    }
    const start = content.length;
    content += text.data;
    nodes.push({ text, start, end: content.length });
  }
  const ranges: Range[] = [];
  let i = 0;
  for (const match of tagMatches(content)) {
    const end = match.index + match[0].length;
    const start = end - match[1].length - 1;
    while (nodes[i] && nodes[i].end <= start) i++;
    const first = nodes[i];
    while (nodes[i] && nodes[i].end < end) i++;
    const last = nodes[i];
    if (!first || !last) continue;
    const range = new Range();
    range.setStart(first.text, start - first.start);
    range.setEnd(last.text, end - last.start);
    ranges.push(range);
  }
  return ranges;
}

function observe(editor: HTMLElement, highlight: Highlight) {
  const lines = new Map<Element, Range[]>();
  const clear = (line: Element) => {
    for (const range of lines.get(line) ?? []) highlight.delete(range);
    lines.delete(line);
  };
  const update = (line: Element) => {
    clear(line);
    if (line.closest("editor-host") !== editor || !line.closest("rich-text"))
      return;
    const ranges = rangesFor(line);
    if (ranges.length) lines.set(line, ranges);
    for (const range of ranges) highlight.add(range);
  };
  const observer = new MutationObserver((mutations) => {
    const dirty = new Set<Element>();
    for (const mutation of mutations) {
      const el =
        mutation.target instanceof Element
          ? mutation.target
          : mutation.target.parentElement;
      const line = el?.closest("v-line");
      if (line) dirty.add(line);
      for (const node of [...mutation.removedNodes, ...mutation.addedNodes]) {
        if (!(node instanceof Element)) continue;
        if (node.matches("v-line")) dirty.add(node);
        for (const child of node.querySelectorAll("v-line")) dirty.add(child);
      }
    }
    for (const line of dirty) update(line);
  });
  editor.querySelectorAll("v-line").forEach(update);
  observer.observe(editor, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  return () => {
    observer.disconnect();
    for (const line of lines.keys()) clear(line);
  };
}

export function highlightTags(ctx: PluginContext) {
  if (
    typeof CSS === "undefined" ||
    !CSS.highlights ||
    typeof Highlight === "undefined"
  ) {
    ctx.ui.injectStyle(`mark.hashieh-tag { ${colors} }`);
    return;
  }
  const highlight = new Highlight();
  CSS.highlights.set(name, highlight);
  ctx.ui.injectStyle(`
    mark.hashieh-tag { color:inherit; background:none; }
    ::highlight(${name}) { ${colors} }
  `);
  const observers = new Map<HTMLElement, () => void>();
  const click = (event: MouseEvent) => {
    if (
      event.button ||
      event.shiftKey ||
      event.ctrlKey ||
      event.metaKey ||
      !(event.target instanceof Element) ||
      !getSelection()?.isCollapsed
    )
      return;
    const line = event.target.closest("v-line");
    if (
      !line ||
      !observers.has(line.closest("editor-host")!) ||
      !ctx.commands.has("blocks.tags")
    )
      return;
    for (const range of highlight) {
      if (!(range instanceof Range) || !line.contains(range.startContainer))
        continue;
      if (
        ![...range.getClientRects()].some(
          (b) =>
            b.left <= event.clientX &&
            event.clientX <= b.right &&
            b.top <= event.clientY &&
            event.clientY <= b.bottom,
        )
      )
        continue;
      void ctx.commands
        .execute("blocks.tags", range.toString().slice(1))
        .catch(ctx.log.error);
      break;
    }
  };
  document.addEventListener("click", click, { signal: ctx.signal });
  ctx.onDispose(() => {
    for (const stop of observers.values()) stop();
    observers.clear();
    if (CSS.highlights.get(name) === highlight) CSS.highlights.delete(name);
  });
  return {
    attach(editor: HTMLElement) {
      if (!observers.has(editor))
        observers.set(editor, observe(editor, highlight));
    },
    detach(editor: HTMLElement) {
      observers.get(editor)?.();
      observers.delete(editor);
    },
  };
}
