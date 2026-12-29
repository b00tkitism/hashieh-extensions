import type {
  Integrations,
  IntegrationService,
  IntegrationStatus,
  IntegrationSyncResult,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function integrationsFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  const api: Integrations = ctx.integrations;
  return {
    integrationsSupported: () =>
      ctx.env.supports("integrations") &&
      ctx.permissions.has("integrations.read") &&
      ctx.permissions.has("integrations.sync") &&
      ctx.permissions.has("settings.open") &&
      ctx.permissions.has("workspace.write"),
    async integrationStatus(
      service: IntegrationService,
    ): Promise<IntegrationStatus> {
      const current = await api.status(workspace(), service, {
        signal: new AbortController().signal,
      });
      return {
        service: current.service,
        connection: current.connection,
        settings: current.settings,
        sync: current.sync,
      };
    },
    openIntegration: (service: IntegrationService) =>
      api.openSettings(workspace(), service),
    syncIntegration: (
      service: IntegrationService,
    ): Promise<IntegrationSyncResult> =>
      api.requestSync(workspace(), service, {
        signal: new AbortController().signal,
      }),
  };
}
