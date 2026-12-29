# Accessible controls and display preferences

Check `ctx.env.supports("accessibility")` on SDK 1.1.0 or later. These UI helpers run in the current app on desktop, mobile and web. They work locally without a network request or an extra grant. They expose no note content, input values or app DOM. For an older host use `ctx.ui.controls.toolbar`, visible status text and the basic fields of `ctx.ui.appearance()`.

## Keep a group of custom buttons keyboard accessible

Use a localized visible button name and a short localized group label. Buttons must be detached, distinct and from the current document. The returned element belongs in your panel, settings or view mount. Dispose the group alongside its mount.

```ts
import type { Disposable, PluginContext } from "@hashieh-ext/api";

export function sectionControls(
  ctx: PluginContext,
  mount: HTMLElement,
  previous: () => void,
  next: () => void,
): Disposable {
  const title = ctx.i18n.t("sections");
  const actions = [
    { label: ctx.i18n.t("previous"), onClick: previous },
    { label: ctx.i18n.t("next"), onClick: next },
  ];
  if (!ctx.env.supports("accessibility")) {
    const toolbar = ctx.ui.controls.toolbar(title, actions);
    mount.append(toolbar);
    return { dispose: () => toolbar.remove() };
  }
  const buttons = actions.map(({ label, onClick }) =>
    ctx.ui.controls.button(label, { onClick }));
  const group = ctx.ui.keyboardGroup(title, buttons, {
    orientation: "horizontal",
    wrap: false,
  });
  mount.append(group.element);
  group.refresh();
  return { dispose() {
    group.dispose();
    group.element.remove();
  }};
}
```

The toolbar has one tab stop among enabled buttons. Left and Right follow the current writing direction. Vertical groups use Up and Down. Home and End go to the ends. Navigation wraps unless `wrap` is false. Tab, Shift+Tab, Enter, Space, shortcuts and composition retain their native behavior. Tapping or focusing an item updates the tab stop.

Each group accepts one to 100 buttons and a single-line name of up to 160 UTF-16 units. One extension can hold up to 48 groups. Native disabled, hidden, inert and related ARIA changes are observed. Call `refresh()` for other layout changes. To change the set of buttons, dispose the old group and build another one. Removal or disposal restores original tab indices. Buttons transferred to a new group keep their original tab indices for the final disposal.

## Announce status and return focus

Pair a visible status with `ctx.ui.announce(ctx.i18n.t("saved"))`. The host attributes the text to your extension in the same live regions it uses for notifications. The default priority is `polite`. Reserve `"assertive"` for urgent interruptions. Pass plain, localized text without control characters, up to 512 UTF-16 units. Avoid private information. The host allows six requests per extension in five seconds, including cancelled requests. Dispose the returned handle to cancel or withdraw the message. An assistive device may have already started reading it.

Call `const back = ctx.ui.rememberFocus()` before temporarily moving focus within a toolbar or opening a temporary view. Call `back.restore()` once after dismissal, or `back.dispose()` to abandon it. The bookmark lasts up to 30 seconds. Each extension may hold 16 at once. Restoration returns `false` when the target disappeared, is disabled, belongs to a different list item or toolbar, or focus has moved to an unrelated control. It never follows the user to another page or dialog. Ordinary host panels already restore focus on close.

Pending speech and bookmarks end on a page, pane, workspace or account change, leaving the owning panel, or extension disposal. Host confirmation dialogs and other extensions' panels cannot receive your messages. A blocked announcement reports `unavailable`. Invalid arguments report `invalid` and excess registrations or requests report `limit`. Extension disposal also removes keyboard and appearance listeners. Nothing is queued for reconnect.

## Follow the user's preferences

`ctx.ui.appearance()` returns the current theme, locale, direction, reduced motion and coarse pointer preferences. With `accessibility` it also returns these values.

| Field | Values | Suggested response |
| --- | --- | --- |
| `contrast` | `"more"`, `"less"`, `"custom"` or `"default"` | Use text and shape as well as color, especially for warnings. |
| `forcedColors` | boolean | Keep system colors, visible borders and native focus outlines. |
| `reducedTransparency` | boolean | Use opaque surfaces for menus and overlays. |

Host controls already follow the app theme. Keep touch targets large enough for the platform. For changes while mounted, subscribe with `ctx.ui.onAppearanceChange(render)` and dispose the returned subscription on unmount. If a browser does not report a preference, the corresponding value is `"default"` or `false`.
