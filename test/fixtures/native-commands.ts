import type {
  NativeCommandAvailability,
  NativeCommandDescription,
  NativeCommandId,
  NativeCommandOptions,
  NativeCommandRequest,
  NativeCommandResult,
  NativeCommands,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function nativeCommandsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const commands: NativeCommands = ctx.commands.native;
  const options = (): NativeCommandOptions => ({
    signal: new AbortController().signal,
  });
  return {
    nativeCommandsSupported: () =>
      ctx.env.supports("native-commands") &&
      ctx.permissions.has("workbench.read") &&
      ctx.permissions.has("workbench.navigate"),
    newNativeCommandNote: () =>
      ctx.docs.create(workspace(), {
        title: "فرمان‌ها · Native commands",
        blocks: [
          { flavour: "affine:paragraph", text: "Native command origin" },
        ],
      }),
    nativeCommandList() {
      const entries: NativeCommandDescription[] = commands.list();
      return entries.map((item) => {
        const id: NativeCommandId = item.id;
        return { id, title: item.title };
      });
    },
    async nativeAvailability(request: NativeCommandRequest) {
      const state: NativeCommandAvailability = await commands.availability(
        workspace(),
        request,
        options(),
      );
      return state.available
        ? { available: true }
        : { available: false, reason: state.reason, message: state.message };
    },
    async runNativeCommand(
      request: NativeCommandRequest,
    ): Promise<NativeCommandResult> {
      const result = await commands.run(workspace(), request, options());
      if (result.id !== request.id)
        throw new Error("Wrong native command result");
      return result;
    },
    async nativeSidebarState() {
      const state = await commands.run(workspace(), {
        id: "workbench.sidebarState.v1",
      });
      return { navigation: state.navigation, tools: state.tools };
    },
    async cancelledNativeCommand() {
      const controller = new AbortController();
      controller.abort();
      try {
        await commands.run(
          workspace(),
          { id: "workbench.search.v1" },
          { signal: controller.signal },
        );
        return false;
      } catch (error) {
        return error instanceof DOMException && error.name === "AbortError";
      }
    },
  };
}
