// The internals tier reaches AFFiNE's own services. They change with AFFiNE, so
// affine-plugin.json names the versions in engines.affine.
import type { InternalsContext } from "@hashieh-ext/internals";

export function activate(ctx: InternalsContext) {
  ctx.commands.register("__ID__.tags", () => {
    // Do not keep a service: another workspace has another one.
    const { tagList } = ctx.framework.get(ctx.services.TagService);
    const names = tagList.tags$.value.map((tag) => tag.value$.value);
    ctx.ui.notify(names.sort().join(", ") || "No tags yet");
  });
}
