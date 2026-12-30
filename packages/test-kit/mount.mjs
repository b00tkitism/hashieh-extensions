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

/** The pages of one editor and their addresses, which a reload keeps. */
export const createPages = () => ({ mounted: new Map(), opened: new Map() });

// What is beside a note ends with the host, as at a reload.
const workbenches = new WeakMap();
const running = ({ lifetime }) => !lifetime.disposed;
const stopped = ({ lifetime }) => lifetime.disposed;

function workbench(runtime) {
  let found = workbenches.get(runtime);
  if (!found) {
    // The first pane is the one in use, whose sidebar `views.open` names.
    found = { panes: [runtime.views], mounted: new Map() };
    workbenches.set(runtime, found);
  }
  return found;
}

/**
 * `views.open` of a main view. In the active place it changes the page shown
 * last. A page that is yet to be mounted gets the parameters otherwise.
 */
export function openPage({ mounted, opened }, tab, route, at) {
  const page =
    at === "active" && [...(mounted.get(tab) ?? [])].findLast(running);
  if (page) page.change(route.params, "push", route.path);
  else opened.set(tab, { ...route, at });
}

const shownIn = (mounted, tab) => {
  const here = mounted.get(tab) ?? new Set();
  mounted.set(tab, here);
  return here;
};

/** What one mount of a view starts with, and where its parameters go. */
function viewPlace(
  runtime,
  pages,
  { tab, lifetime, declaration },
  change,
  read,
) {
  if (declaration.location === "sidebar") {
    const { panes, mounted } = workbench(runtime);
    const here = shownIn(mounted, tab);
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
      // The test's `mount` or `update` gave them. In the app a sidebar view
      // has its parameters from its pane, so they are there afterwards.
      keep(params) {
        // A mount that has ended must not change its successor.
        if (!here.has(panel) || !running(panel)) return;
        seen = params;
        runtime.views.setPanel(tab, { params }, pane);
      },
      shown() {},
      leave() {
        stop();
        here.delete(panel);
      },
    };
  }

  const { mounted, opened } = pages;
  const here = shownIn(mounted, tab);
  const page = { lifetime, change, read };
  const sent = opened.get(tab);
  // A page opened beside an empty one leaves that one its address.
  const empty =
    !sent || sent.at === "active" ? [...here].find(stopped) : undefined;
  here.add(page);
  const route = sent ?? empty?.read();
  return {
    params: route?.params ?? {},
    path: route?.path ?? [],
    set: change,
    // `read` has them.
    keep() {},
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
  pages,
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
      `No plugin has registered a slot or view "${id}". Declare it in the manifest and call register in activate.`,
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
  // The app has new parameters at once and draws again after the call, not
  // inside it. What is drawn later is the newest, also after an `update`.
  let approveLeave;
  const change = (params, _history, path = current.path) => {
    if (approveLeave && !approveLeave()) return;
    if (!sidebar && current.path.join("/") !== path.join("/")) {
      title = view.declaration.title;
    }
    current = { ...current, params, path };
    queueMicrotask(show);
  };
  const place =
    view &&
    viewPlace(runtime, pages, { ...view, lifetime }, change, () => ({
      path: current.path,
      params: current.params,
    }));
  let current = view
    ? {
        path: place.path,
        params: place.params,
        workspaceId,
        ...(sidebar && { docId }),
        ...props,
      }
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
            sidebar,
            hold: sidebar
              ? undefined
              : (label) =>
                  runtime.unsavedWork.holdView(
                    owner.manifest,
                    label,
                    (check) => {
                      approveLeave = check;
                      return () => {
                        approveLeave = undefined;
                      };
                    },
                  ),
            onUnavailable() {
              place.leave();
              point.dispose();
            },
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
  const draw = (next) => {
    current = { ...current, ...next };
    show();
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
      if (next.params) place?.keep(next.params);
      draw(next);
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
    if (props.params) place?.keep(props.params);
    show();
  } catch (error) {
    api.dispose();
    throw error;
  }
  place?.shown();
  return api;
}
