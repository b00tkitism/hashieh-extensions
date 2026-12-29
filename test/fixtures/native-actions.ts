import type {
  Disposable,
  NativeActionAvailability,
  NativeActionHandle,
  NativeActionKind,
  NativeActionOptions,
  NativeActionRequest,
  NativeActions,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function nativeActionsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const service: NativeActions = ctx.nativeActions;
  const commandId = "capability-consumer.native-test";
  let action: Disposable | undefined;
  let calls = 0;
  let handle: NativeActionHandle | null = null;
  let result: unknown;
  let cancel: AbortController | undefined;
  async function run(
    kind: NativeActionKind | "badge" | "sharedFile",
    options: NativeActionOptions,
  ) {
    const ws = workspace();
    if (kind === "sharedFile") {
      const file = await service.requestSharedFile(ws, options);
      return (
        file && {
          name: file.name,
          size: file.size,
          type: file.type,
          text: await file.text(),
        }
      );
    }
    if (kind === "badge") handle = await service.requestBadge(ws, 7, options);
    else {
      const request: NativeActionRequest = {
        kind,
        commandId,
        signal: options.signal,
      };
      handle = await service.requestAction(ws, request);
    }
    return handle && { active: !handle.signal.aborted, url: handle.url };
  }
  const close = () => {
    handle?.dispose();
    cancel?.abort();
  };
  ctx.subscriptions.push({
    dispose() {
      close();
      action?.dispose();
    },
  });
  return {
    nativeActionsSupported: () =>
      ctx.env.supports("native-actions") &&
      ctx.permissions.has("native.actions") &&
      ctx.permissions.has("files.shared"),
    async prepareNativeActions() {
      close();
      action?.dispose();
      action = ctx.commands.add({
        id: commandId,
        title: "Native action · کنش",
        run: () => {
          calls++;
        },
      });
      const available: NativeActionAvailability = await service.availability();
      return {
        platform: ctx.env.platform,
        commandId,
        tray: available.tray,
        badge: available.badge,
        deepLink: available.deepLink,
        shortcut: available.shortcut,
        sharedFile: available.sharedFile,
      };
    },
    beginNativeAction(kind: NativeActionKind | "badge" | "sharedFile") {
      close();
      cancel = new AbortController();
      const options: NativeActionOptions = { signal: cancel.signal };
      result = undefined;
      void run(kind, options).then(
        (value) => {
          if (options.signal === cancel?.signal) result = { value };
        },
        (error) => {
          if (options.signal === cancel?.signal)
            result = {
              code: error.name === "AbortError" ? error.name : error.code,
              message: error.message,
            };
        },
      );
    },
    nativeActionState: () => ({
      result,
      calls,
      active: !!handle && !handle.signal.aborted,
    }),
    releaseNativeAction: () => handle?.dispose(),
    cancelNativeAction: () => cancel?.abort(),
    disposeNativeCommand: () => action?.dispose(),
  };
}
