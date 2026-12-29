import type {
  PluginContext,
  RuntimeDiagnostics,
  RuntimeFeature,
  RuntimeOptions,
  RuntimeRecovery,
  RuntimeReport,
  RuntimeStatus,
  RuntimeStorageUsage,
} from "@hashieh-ext/api";

export function runtimeDiagnosticsFixture(ctx: PluginContext) {
  const diagnostics: RuntimeDiagnostics = ctx.diagnostics;
  const key = "runtime-example-" + crypto.randomUUID();
  const local = () => ctx.storage.local.open("runtime-example");
  const usage = (data: RuntimeStorageUsage) => ({
    bytes: data.bytes,
    status: data.status,
  });
  return {
    runtimeDiagnosticsSupported: () =>
      ctx.env.supports("runtime-diagnostics") &&
      ctx.permissions.has("storage") &&
      ctx.permissions.has("sync.read"),
    async setRuntimeExample(enabled: boolean) {
      const storage = await local();
      if (enabled) {
        ctx.storage.device.set(key, "Private device example · خصوصی");
        await storage.commit([{ key, value: new ArrayBuffer(4096) }]);
      } else {
        ctx.storage.device.delete(key);
        await storage.commit([{ key, delete: true }]);
      }
    },
    async readRuntimeDiagnostics(cancel = false) {
      const controller = new AbortController();
      const options: RuntimeOptions = { signal: controller.signal };
      if (cancel && options.signal) controller.abort();
      const data: RuntimeReport = await diagnostics.runtime(options);
      const workspace: RuntimeStatus = data.workspace;
      const unsupported: readonly RuntimeFeature[] = data.unsupported;
      const recovery: readonly RuntimeRecovery[] = data.recovery;
      return {
        id: ctx.plugin.id,
        platform: data.platform,
        device: data.device,
        workspace,
        queued: data.queued,
        running: data.running,
        stalled: data.stalled,
        scheduledRetries: data.scheduledRetries,
        retriesWaiting: data.retriesWaiting,
        droppedEvents: data.droppedEvents,
        deviceStorage: usage(data.deviceStorage),
        localCollections: usage(data.localCollections),
        unsupported,
        recovery,
      };
    },
  };
}
