import type { PluginContext } from "@hashieh-ext/api";

export function accessAuditFixture(ctx: PluginContext) {
  const code = (error: unknown) =>
    error && typeof error === "object" && "code" in error
      ? error.code
      : "unknown";
  return {
    auditSupported: () => ctx.env.supports("access-audit"),
    auditCalendarAllowed: () => ctx.permissions.has("calendar.read"),
    async exerciseAudit() {
      const outcomes: unknown[] = [];
      // No request can leave the host. A socket is not an allowed external
      // link, the consumer has no net grant and the workspace ID is invalid.
      try {
        ctx.ui.openExternal(
          "wss://private-user:private-password@audit.example.test:8443/private-path?private-key=yes#private-fragment",
        );
      } catch (error) {
        outcomes.push(code(error));
      }
      try {
        await ctx.net.fetch("https://audit.example.test/private-path", {
          signal: AbortSignal.abort(),
        });
      } catch (error) {
        outcomes.push(code(error));
      }
      try {
        await ctx.workspaces.requestOpen("private workspace name");
      } catch (error) {
        outcomes.push(code(error));
      }
      return { id: ctx.plugin.id, outcomes };
    },
  };
}
