# Nested views and links

Declare a main view in `contributes.views` and check
`ctx.env.supports("view-routes")`. Include `view-routes` in
`requiredFeatures` if the package depends on nested links. The existing
`views` feature still covers a main view with a flat string map.

A renderer can register, open and link only its own declared views. These
operations need no additional grant. Writing a link to a note requires the
usual `workspace.write` grant and permission to edit the note. Resolving
a resource still requires the read grants, workspace rights and scope
membership for that resource. A link confers no rights.

## Give the user a link

For a package named `org.example.samples` with a main view named
`samples.list`, the following code gives the user a link and a separate
action to open another instance.

```ts
import type { PluginContext, ViewRoute } from "@hashieh-ext/api";

export function sampleActions(ctx: PluginContext, sampleId: string) {
  if (!ctx.env.supports("view-routes")) return;
  const route: ViewRoute = {
    path: ["samples", sampleId],
    params: { filter: "recent" },
  };
  return {
    href: ctx.ui.views.link("samples.list", route),
    openBeside: () => ctx.ui.views.open("samples.list", { ...route, at: "beside" }),
  };
}
```

The host chooses the active workspace and server. An ordinary link in a
note can reopen the same view in that workspace. A local workspace stays
local. Desktop supports a second pane, a browser may open another tab on
a user gesture and mobile opens in place. See [tabs and panes](workbench-layout.md)
for native destinations. Other renderers cannot use that API to inspect
the private state of a plugin view.

Keep secrets, personal details, tokens and unsaved content out of the
path and query. They can appear in notes, browser history and server logs.

## Recheck access after every change

A reload starts a new mount. A view with `update` receives changes in
place. The stable `view` handle belongs to one instance, while each
`route.signal` ends on the next change, denial or disposal. Cancel pending
work and check the signal again before drawing or changing a title.

This example takes a resource reader from the caller. It must enforce
current access, return no title for a missing or denied resource and stop
watching when the signal aborts.

```ts
import type { PluginContext, ViewProps } from "@hashieh-ext/api";

export function registerList(
  ctx: PluginContext,
  watch: (
    id: string,
    signal: AbortSignal,
    onChange: (title?: string) => void,
  ) => void,
) {
  if (!ctx.env.supports("view-routes")) return;
  return ctx.ui.views.register("samples.list", (element, initial) => {
    function show({ view, route }: ViewProps) {
      element.replaceChildren();
      view.setTitle("");
      const [group, id] = route.path;
      if (route.path.length === 0) {
        element.textContent = "Choose a sample";
        return;
      }
      if (group !== "samples" || !id || route.path.length !== 2) {
        route.unavailable();
        return;
      }
      watch(id, route.signal, title => {
        if (route.signal.aborted) return;
        if (!title) return route.unavailable();
        view.setTitle(title);
        element.textContent = title;
      });
    }
    show(initial);
    return { update: show, dispose: () => element.replaceChildren() };
  });
}
```

Use `route.unavailable()` when the target disappears or access is revoked.
The host aborts that instance, drops its content and title, clears its
pending edit marker and offers a generic notice with Retry. Retry creates
a new instance and must recheck access. A denial from an older route has
no effect. The package owns resource lookup and the meaning of each ID.
Avoid echoing an inaccessible name or the reason for denial.

## History and pending edits

- `view.setRoute({ path, params }, { history: "push" })` adds a step for Back.
  The default replaces the current step. Omitted path or parameters reset
  to the root or an empty map. A new path clears the prior resource title.
- `view.setParams(params)` keeps the path. Pass `{ history: "push" }` as
  the second argument to preserve an earlier filter as a separate step.
- `const pending = view.unsavedWork("Edit sample")` marks one main-view
  instance. Release it with `pending.dispose()` after saving or discarding.
  A second active marker throws `busy`. The host asks before replacing
  this pane's address, including Back and Forward. A refusal retains the
  edit. Approval drops the marker. Closing the window also uses the host's
  unsaved-work checks. Persist drafts separately for forced process exits.
- An in-place navigation can be declined. Draw the new route only after
  receiving it through a mount or update. Keep sidebar state in
  `setParams`. Sidebar tabs have no link, nested route or pane history.

## Address validation

The host writes the package and view IDs under
`/workspace/<workspace>/plugin/<package>/<view>`. Use decoded IDs with
the API. Each of up to eight path segments must be nonempty, at most
128 UTF-16 units and free of slashes, backslashes and control characters.
A segment equal to `.` or `..` is invalid. The encoded suffix, including
path separators, can occupy at most 2,048 characters.

Parameter names are nonempty and values are strings. The encoded `p.`
query is limited to 4,000 characters. Control characters, malformed
Unicode and duplicate decoded parameter names are rejected. The workspace
owns unprefixed query flags. The view path and search together are limited
to 8,192 characters. Invalid API inputs throw `invalid` or `limit`.
Malformed incoming targets show an unavailable page before the renderer
mounts. Missing packages show the host's fallback. Deployment builds keep
the plugin manager hidden.

The [SDK test kit](../packages/test-kit/README.md) preserves main-view
addresses across simulated restarts and independent mounts. Its origin
`https://kit.invalid` is synthetic. Test mobile Back, system link dispatch
and actual browser history on each target client.
