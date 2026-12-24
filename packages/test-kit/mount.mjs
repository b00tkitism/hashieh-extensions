// Shows one slot or view of an installed plugin, with the host's own rules for
// activation, props, updates and disposal. The app draws these with React; a
// test needs the element alone.

/** What the app does before it shows a slot or view. */
async function activate(runtime, id) {
  for (const [pluginId, entry] of runtime.entries) {
    const { slots, views } = entry.manifest.contributes;
    const slot = slots.find((item) => item.id === id);
    if (slot || slots.some((item) => item.slot === id)) {
      await runtime.fire(`onSlot:${slot?.slot ?? id}`);
    }
    if (views.some((item) => item.id === id)) {
      await runtime.activate(pluginId);
    }
  }
}

// Where views are shown. A page of a main view keeps its parameters in an
// address of its own, a sidebar view keeps them in its pane of a split view.
// A mount whose plugin stopped is still there, but empty: the next mount of the
// view takes its place, as the app mounts the view there again.
const workbenches = new WeakMap();
const running = ({ lifetime }) => !lifetime.disposed;
const stopped = ({ lifetime }) => lifetime.disposed;

function workbench(runtime) {
  let found = workbenches.get(runtime);
  if (!found) {
    // The first pane is the one in use, whose sidebar `views.open` names.
    found = { panes: [runtime.views], mounted: new Map(), opened: new Map() };
    workbenches.set(runtime, found);
  }
  return found;
}

/**
 * `views.open` of a main view. In the active place it changes the page shown
 * last. A page that is yet to be mounted gets the parameters otherwise.
 */
export function openPage(runtime, tab, params, at) {
  const { mounted, opened } = workbench(runtime);
  const page =
    at === "active" && [...(mounted.get(tab) ?? [])].findLast(running);
  if (page) page.change(params);
  else opened.set(tab, { params, at });
}

/** What one mount of a view starts with, and where its `setParams` goes. */
function viewPlace(runtime, { tab, lifetime, declaration }, change, read) {
  const { panes, mounted, opened } = workbench(runtime);
  const here = mounted.get(tab) ?? new Set();
  mounted.set(tab, here);

  if (declaration.location === "sidebar") {
    // While the view is shown, another mount of it is in another pane.
    const taken = new Set([...here].filter(running).map(({ pane }) => pane));
    let pane = panes.find((item) => !taken.has(item));
    if (!pane) panes.push((pane = {}));
    const panel = { lifetime, pane };
    here.add(panel);
    const kept = () => runtime.views.panel(tab, pane)?.params;
    let seen = kept();
    const stop = runtime.updates.subscribe(() => {
      const params = kept();
      if (params === seen) return;
      seen = params;
      if (params) change(params);
    });
    return {
      params: seen ?? {},
      set: (params) => runtime.views.setPanel(tab, { params }, pane),
      shown() {},
      leave() {
        stop();
        here.delete(panel);
      },
    };
  }

  const page = { lifetime, change, read };
  const sent = opened.get(tab);
  // A page opened beside an empty one leaves that one its address.
  const empty =
    !sent || sent.at === "active" ? [...here].find(stopped) : undefined;
  here.add(page);
  return {
    params: sent?.params ?? empty?.read() ?? {},
    set: change,
    shown() {
      // This page has them now. The next one is opened afresh.
      here.delete(empty);
      if (opened.get(tab) === sent) opened.delete(tab);
    },
    leave: () => here.delete(page),
  };
}

export async function mountContribution({
  runtime,
  host: { MountPoint, Signal, viewTab, withHandle },
  body,
  id,
  props = {},
  docId,
  workspaceId,
}) {
  await activate(runtime, id);
  const slots = [...runtime.slots];
  const [, slot] =
    slots.find(([key]) => key.endsWith(`/${id}`)) ??
    slots.find(([, entry]) => entry.slot === id) ??
    [];
  let view;
  let owner = slot?.owner;
  for (const [pluginId, entry] of runtime.entries) {
    const declaration = entry.manifest.contributes.views.find(
      (declared) => declared.id === id,
    );
    const registration =
      declaration && runtime.views.mounts.get(`${pluginId}/${id}`);
    if (!slot && registration) {
      view = { ...registration, declaration, tab: viewTab(pluginId, id) };
      owner = registration.owner;
    }
  }
  if (!owner) {
    throw new Error(
      `No plugin has registered a slot or view "${id}". Declare it in the manifest, call register in activate, and for a slot name an activation event such as onSlot.`,
    );
  }

  // What was registered ends with this run of its plugin, and the mount too.
  const { lifetime } = owner;
  const document = body.ownerDocument;
  const element = body.appendChild(document.createElement("div"));
  const changed = new Signal();
  let visible = true;
  let title = view?.declaration.title ?? "";
  let failure;
  const sidebar = view?.declaration.location === "sidebar";
  // The app draws again after the call, not inside it.
  const place =
    view &&
    viewPlace(
      runtime,
      { ...view, lifetime },
      (params) => queueMicrotask(() => api.update({ params })),
      () => current.params,
    );
  let current = view
    ? { params: place.params, workspaceId, ...(sidebar && { docId }), ...props }
    : {
        ...(slot.slot === "doc.sidebar" && { docId, workspaceId }),
        ...props,
      };

  // The handle of a view is the host's, with its checks of what a view asks.
  const mount = view
    ? withHandle(
        view.fn,
        {
          current: {
            onTitle(value) {
              title = value || view.declaration.title;
            },
            onParams: place.set,
          },
        },
        {
          get visible() {
            return visible;
          },
          changed,
        },
      )
    : slot.fn;

  const point = new MountPoint({
    name: view ? "View mount" : "Slot mount",
    lenient: !view,
    open: () => element.appendChild(document.createElement("div")),
    close(reason) {
      element.replaceChildren();
      // As in the app, the next mount starts with the manifest's title.
      title = view?.declaration.title ?? "";
      failure = reason;
    },
  });
  let disposed = false;
  const show = () => {
    // A closed page or tab mounts nothing again.
    if (disposed) return;
    failure = undefined;
    point.show({ lifetime, mount, props: current });
    if (failure) throw failure;
  };
  const api = {
    element,
    get title() {
      return title;
    },
    get params() {
      return { ...current.params };
    },
    update(next) {
      current = { ...current, ...next };
      show();
    },
    setVisible(value) {
      if (value === visible) return;
      visible = value;
      changed.emit(value);
    },
    dispose() {
      disposed = true;
      place?.leave();
      point.dispose();
      element.remove();
    },
  };
  try {
    show();
  } catch (error) {
    api.dispose();
    throw error;
  }
  place?.shown();
  return api;
}
