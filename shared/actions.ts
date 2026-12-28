import { button } from "./ui";

export const icons = {
  highlight: "m5 14 9-10 6 6-10 9H5v-5Zm4-4 6 6M3 21h18",
  more: "M5 12a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0Zm7.8 0a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0Zm7.8 0a.8.8 0 1 1-1.6 0 .8.8 0 1 1 1.6 0Z",
  inspect: "M4 5h16M4 12h16M4 19h16M8 3v4m8 3v4m-6 3v4",
  link: "m10 13 4-4M7.5 10 5 12.5a4.6 4.6 0 1 0 6.5 6.5l2.5-2.5M10 7.5 12.5 5a4.6 4.6 0 1 1 6.5 6.5L16.5 14",
  embed: "M9 5H5v14h4m6-14h4v14h-4M8 12h8m-3-3 3 3-3 3",
  copy: "M9 9h11v12H9zM5 15H3V3h11v2",
  newCard:
    "M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM9 12h6m-3-3v6",
  review: "M4 10a8 8 0 1 1 1.5 7M4 4v6h6m-1 2 2 2 4-4",
  cards:
    "M5 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm2-3h10M7 12h10M7 16h6",
  query:
    "M4 6a8 3 0 0 0 16 0 8 3 0 0 0-16 0Zm0 0v12a8 3 0 0 0 16 0V6M4 12a8 3 0 0 0 16 0",
  tags: "M10 3 6 21M18 3l-4 18M4 9h17M3 15h17",
  run: "M7 4 20 12 7 20Z",
  pin: "m14 3 7 7-3 1-4 4v4l-9-9h4l4-4 1-3ZM9 15l-6 6",
  back: "M20 12H4m7-7-7 7 7 7",
  dashboard: "M4 4h6v9H4zM14 4h6v5h-6zM4 17h6v3H4zM14 13h6v7h-6z",
  edit: "M4 16 16 4l4 4L8 20H4zM13 7l4 4",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  add: "M12 5v14M5 12h14",
};
export type Icon = keyof typeof icons;

export function action(
  label: string,
  run: () => unknown,
  icon?: keyof typeof icons,
  kind = "",
) {
  const el = button(label, run);
  el.removeAttribute("style");
  el.className = `hsh-action ${kind}`;
  el.type = "button";
  if (icon) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", icons[icon]);
    svg.append(path);
    el.prepend(svg);
  }
  return el;
}

export const actionsCSS = `
button.hsh-action {
  display:inline-flex; align-items:center; justify-content:center; gap:6px; cursor:pointer;
  font:400 14px/20px var(--affine-font-family,system-ui); color:var(--affine-v2-text-primary,inherit);
  padding:5px 10px; min-height:32px; border:1px solid var(--affine-v2-layer-insideBorder-border,#8884);
  border-radius:7px; background:var(--affine-v2-dialog-background-primary,Canvas);
  transition:background-color .12s; text-align:start; box-sizing:border-box; max-width:100%;
  overflow-wrap:anywhere; touch-action:manipulation;
}
button.hsh-action svg {
  width:16px; height:16px; flex:none; stroke:currentColor; stroke-width:1.75;
  stroke-linejoin:round; stroke-linecap:round; fill:none;
}
button.hsh-action:enabled:hover { background:var(--affine-v2-layer-background-hoverOverlay,#8882) }
button.hsh-action:disabled { opacity:.5; cursor:default }
button.hsh-action.hsh-danger { color:var(--affine-v2-input-border-error,#c64a4a) }
button.hsh-action[hidden] { display:none }
button.hsh-action:focus-visible { outline:2px solid var(--affine-primary-color,#1e96eb); outline-offset:-2px }
/* The dialog's generic hover rule loads later. WebView keeps :hover after a tap. */
button.hsh-action.hsh-primary, button.hsh-action.hsh-primary:hover {
  color:white; background:var(--affine-v2-button-primary,#1e96eb); border-color:transparent;
}
button.hsh-action.hsh-primary:enabled:hover { background:var(--hashieh-ext-accent,#1e96eb); filter:brightness(.94) }
button.hsh-action.hsh-nav {
  width:100%; min-height:30px; padding:4px 6px; justify-content:flex-start; border:0;
  border-radius:4px; background:transparent; gap:12px; margin:0; font-size:var(--affine-font-sm,14px);
}
button.hsh-action.hsh-nav:hover { background:var(--affine-v2-layer-background-hoverOverlay,#8882) }
button.hsh-action.hsh-nav svg { width:20px; height:20px; color:var(--affine-v2-icon-primary,#7a7a7a); stroke-width:1.5 }
.hsh-results { overflow:auto; max-height:48dvh; margin:0 -6px; padding:0 2px; overscroll-behavior:contain }
input + .hsh-results { margin-top:12px }
.hsh-results button:not([hidden]) { width:100% }
.hsh-empty { padding:24px; color:var(--hashieh-ext-muted); text-align:center }
.hsh-tools { display:flex; flex-direction:column; gap:4px; padding:2px 0; min-width:0 }
.hsh-controls { display:flex; align-items:center; gap:8px; flex-wrap:wrap }
.hsh-muted { font-size:12px; color:var(--affine-v2-text-secondary,#777); font-variant-numeric:tabular-nums }
.hsh-tools .hsh-muted { padding:2px 6px 6px; text-align:start }
.hsh-results button.hsh-action.hsh-nav:not([hidden]) {
  display:grid; grid-template-columns:18px minmax(0,1fr) auto; gap:9px;
  padding:9px 10px; align-items:center; justify-content:start; border:none;
  border-radius:7px; min-height:38px; line-height:1.5; background:transparent
}
.hsh-results button.hsh-action:enabled:is(:hover,:focus-visible) {
  background:var(--hashieh-ext-hover)
}
.hsh-results button.hsh-action svg { width:17px; height:17px; color:var(--hashieh-ext-muted) }
.hsh-results button.hsh-action small {
  font:400 12px/18px var(--affine-font-family,system-ui);
  max-width:min(28vw,130px); overflow:hidden; white-space:nowrap; text-overflow:ellipsis; color:var(--hashieh-ext-muted)
}
.hsh-results button.hsh-action span {
  text-align:-webkit-match-parent; text-align:match-parent;
  display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden
}
.hsh-hints {
  display:flex; justify-content:flex-end; align-items:center; gap:6px; font-size:12px;
  color:var(--hashieh-ext-muted); border-top:1px solid var(--hashieh-ext-line); padding-top:10px; margin-top:10px
}
.hsh-hints kbd {
  font:inherit; border:1px solid var(--hashieh-ext-line); padding:0 5px; border-radius:4px;
  margin-inline-start:6px; background:var(--affine-v2-layer-background-secondary,#8881)
}
@media (pointer:coarse), (max-width:600px) {
  button.hsh-action, button.hsh-action.hsh-nav { min-height:42px }
  .hsh-tools { gap:0 }
  .hsh-hints { display:none }
  .hsh-results button.hsh-action:not([hidden]) { min-height:44px }
}
`;

export function hints(items: [string, string][]) {
  const el = document.createElement("div");
  el.className = "hsh-hints";
  for (const [shortcut, label] of items) {
    const key = document.createElement("kbd");
    key.textContent = shortcut;
    el.append(key, label);
  }
  return el;
}

// Result sets can change after each keystroke or workspace notification.
// Navigate the buttons that are still present, including "Show more".
export function navigateResults(list: HTMLElement, field: HTMLInputElement) {
  list.onkeydown = (event) => {
    if (event.isComposing || !["ArrowDown", "ArrowUp"].includes(event.key)) {
      return;
    }
    const rows = Array.from(
      list.querySelectorAll<HTMLButtonElement>("button:enabled"),
    );
    const index = rows.indexOf(event.target as HTMLButtonElement);
    if (index >= 0 && field.isConnected) {
      event.preventDefault();
      const next = index + (event.key === "ArrowDown" ? 1 : -1);
      (next < 0 ? field : rows[next])?.focus();
    }
  };
}

export function result(
  label: string,
  context: string,
  icon: Icon,
  run: () => unknown,
) {
  const item = action("", run, icon, "hsh-nav");
  const text = document.createElement("span");
  text.dir = "auto";
  text.textContent = label;
  const detail = document.createElement("small");
  detail.dir = "auto";
  detail.textContent = context;
  item.title = `${label} · ${context}`;
  item.append(text, detail);
  return item;
}
