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
  host: { MountPoint, Signal, withHandle },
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
  const changed = new Signal();
  let visible = true;
  let title = view?.declaration.title ?? "";
  let failure;
  const sidebar = view?.declaration.location === "sidebar";
  let current = view
    ? { params: {}, workspaceId, ...(sidebar && { docId }), ...props }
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
            // The app draws again after the call, not inside it.
            onParams(params) {
              queueMicrotask(() => api.update({ params }));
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
      failure = reason;
    },
  });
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
      changed.emit(value);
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
