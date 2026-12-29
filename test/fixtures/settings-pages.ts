import type {
  Disposable,
  PluginContext,
  SettingsDestination,
  SettingsSection,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function settingsPagesFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let registration: Disposable | undefined;
  return {
    settingsPagesSupported: () =>
      ctx.env.supports("settings-pages") &&
      ctx.permissions.has("settings.open"),
    mountSettingsPage(fa: boolean) {
      registration?.dispose();
      const section: SettingsSection = {
        id: "reading",
        title: fa ? "نمای خواندن" : "Reading view",
        description: fa ? "چیدمان شخصی" : "Personal layout",
        keys: ["hints", "density"],
      };
      registration = ctx.settings.registerSection(workspace(), section);
      return section;
    },
    unmountSettingsPage() {
      registration?.dispose();
      registration = undefined;
    },
    openSettingsPage(destination: SettingsDestination) {
      return ctx.settings.open(workspace(), destination, {
        signal: new AbortController().signal,
      });
    },
    settingsRead: () =>
      ["hints", "density", "other"].map((key) => ctx.settings.get(key)),
    settingsPeer: (key: string, value: string | boolean) =>
      ctx.settings.set(key, value),
  };
}
