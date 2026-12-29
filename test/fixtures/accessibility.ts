import type {
  AccessibilityUI,
  Appearance,
  Disposable,
  FocusBookmark,
  KeyboardGroup,
  KeyboardGroupOptions,
  Panel,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function accessibilityFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const ui: AccessibilityUI = ctx.ui;
  let panel: Panel | undefined;
  let restored: boolean | undefined;
  let mark = "idle";
  let presses = 0;
  let updates = 0;
  const display = (value: Appearance) => ({
    contrast: value.contrast,
    forcedColors: value.forcedColors,
    reducedTransparency: value.reducedTransparency,
    reducedMotion: value.reducedMotion,
  });
  let preferences: ReturnType<typeof display> | undefined;
  return {
    accessibilitySupported: () =>
      ctx.env.supports("accessibility") && !workspace().shared,
    openAccessibility(fa: boolean) {
      panel?.dispose();
      presses = updates = 0;
      restored = undefined;
      mark = "idle";
      panel = ctx.ui.openPanel(
        fa ? "دسترسی‌پذیری" : "Accessibility",
        (root) => {
          let saved: FocusBookmark | undefined;
          let speech: Disposable | undefined;
          let alert: Disposable | undefined;
          const place = ctx.ui.controls.button(fa ? "ثبت" : "Mark", {
            onClick() {
              try {
                saved?.dispose();
                saved = ui.rememberFocus();
                speech?.dispose();
                speech = ui.announce(fa ? "موقعیت ثبت شد" : "Position marked");
                mark = "accepted";
              } catch (error) {
                mark =
                  error instanceof Error && "code" in error
                    ? String(error.code)
                    : "failed";
                throw error;
              }
            },
          });
          place.autofocus = true;
          const skip = ctx.ui.controls.button(fa ? "خالی" : "Empty");
          skip.disabled = true;
          const back = ctx.ui.controls.button(fa ? "بازگشت" : "Return", {
            onClick() {
              restored = saved?.restore();
            },
          });
          const retry = ctx.ui.controls.button(fa ? "دوباره" : "Retry", {
            onClick() {
              alert?.dispose();
              alert = ui.announce(
                fa ? "دوباره امتحان کنید" : "Try again",
                "assertive",
              );
              presses++;
            },
          });
          const options: KeyboardGroupOptions = {
            orientation: "horizontal",
            wrap: true,
          };
          const tools: KeyboardGroup = ui.keyboardGroup(
            fa ? "ابزارها" : "Tools",
            [place, skip, back, retry],
            options,
          );
          tools.element.dir = fa ? "rtl" : "ltr";
          root.append(tools.element);
          tools.refresh();
          preferences = display(ctx.ui.appearance());
          const changes = ctx.ui.onAppearanceChange((value) => {
            updates++;
            preferences = display(value);
          });
          return {
            dispose() {
              saved?.dispose();
              speech?.dispose();
              alert?.dispose();
              changes.dispose();
              tools.dispose();
            },
          };
        },
        { presentation: "auto" },
      );
    },
    accessibilityState: () => ({
      mark,
      restored,
      presses,
      updates,
      preferences,
    }),
    closeAccessibility() {
      panel?.dispose();
      panel = undefined;
    },
  };
}
