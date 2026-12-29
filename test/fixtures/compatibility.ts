import type {
  FeatureCompatibility,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

export function compatibilityFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  return {
    readCompatibility(names: readonly string[]) {
      if (!ctx.env.supports("capability-compatibility"))
        throw new Error("Missing compatibility check");
      const state: FeatureCompatibility = ctx.env.compatibility(names);
      return {
        id: ctx.plugin.id,
        workspaceId: workspace().id,
        platform: ctx.env.platform,
        known: names.map((name) => ctx.env.supports(name)),
        supported: state.supported,
        missing: state.missing,
        recovery: state.recovery,
      };
    },
  };
}
