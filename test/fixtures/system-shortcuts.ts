import type {
  Disposable,
  PluginContext,
  SystemShortcutResult,
  SystemShortcuts,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function systemShortcutsFixture(ctx: PluginContext, workspace: () => WorkspaceInfo) {
  const keys: SystemShortcuts = ctx.systemShortcuts;
  const command = "capability-consumer.system-test";
  let calls = 0;
  let active: Disposable | undefined;
  let stop = new AbortController();
  return {
    systemSupported: () =>
      ctx.env.supports("system-shortcuts") && ctx.permissions.has("shortcuts.system"),
    systemCommand() {
      active?.dispose();
      stop = new AbortController();
      active = ctx.commands.add({
        id: command,
        title: "Test shortcut · میان‌بر",
        run: () => { calls++; },
      });
    },
    async systemBind(keybinding: string): Promise<SystemShortcutResult> {
      return keys.request(workspace(), command, keybinding, { signal: stop.signal });
    },
    systemAbort: () => stop.abort(),
    systemCurrent: () => keys.current(command),
    systemRelease: () => keys.release(command),
    systemCalls: () => calls,
    systemDispose: () => active?.dispose(),
  };
}
