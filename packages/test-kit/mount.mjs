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

export async function mountContribution({
  runtime,
  MountPoint,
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
      view = { ...registration, declaration };
      owner = registration.owner;
    }
  }
  if (!owner) {
    throw new Error(
      `No plugin has registered a slot or view "${id}". Declare it in the manifest, call register in activate, and for a slot name an activation event such as onSlot.`,
    );
  }

  const document = body.ownerDocument;
  const element = body.appendChild(document.createElement("div"));
  const visibility = new Set();
  let visible = true;
  let title = view?.declaration.title ?? "";
  let failure;
  let handle;
  let controller;
  const sidebar = view?.declaration.location === "sidebar";
  let current = view
    ? { params: {}, workspaceId, ...(sidebar && { docId }), ...props }
    : {
        ...(slot.slot === "doc.sidebar" && { docId, workspaceId }),
        ...props,
      };

  const viewMount = (container, next) => {
    controller = new AbortController();
    const { signal } = controller;
    handle = {
      signal,
      get visible() {
        return visible;
      },
      onDidChangeVisibility(fn) {
        visibility.add(fn);
        const dispose = () => visibility.delete(fn);
        signal.addEventListener("abort", dispose, { once: true });
        return { dispose };
      },
      setTitle(value) {
        if (!signal.aborted) {
          title = String(value).slice(0, 200) || view.declaration.title;
        }
      },
      setParams(params) {
        if (Object.values(params).some((value) => typeof value !== "string")) {
          throw new TypeError("View parameters must be strings");
        }
        if (!signal.aborted) {
          queueMicrotask(() => api.update({ params: { ...params } }));
        }
      },
    };
    const own = controller;
    const mounted = view.fn(container, { ...next, view: handle });
    if (typeof mounted?.dispose !== "function") return mounted;
    return {
      ...(typeof mounted.update === "function" && {
        update: (value) => mounted.update({ ...value, view: handle }),
      }),
      dispose() {
        own.abort();
        mounted.dispose();
      },
    };
  };

  const point = new MountPoint({
    name: view ? "View mount" : "Slot mount",
    lenient: !view,
    open: () => element.appendChild(document.createElement("div")),
    close(reason) {
      element.replaceChildren();
      failure = reason;
    },
  });
  const mount = view ? viewMount : slot.fn;
  const show = () => {
    failure = undefined;
    point.show({ lifetime: owner.lifetime, mount, props: current });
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
      for (const fn of [...visibility]) fn(value);
    },
    dispose() {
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
  return api;
}
