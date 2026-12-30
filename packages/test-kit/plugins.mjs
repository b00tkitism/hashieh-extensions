// The plugins of one editor. The checked-out or released host does discovery,
// integrity checks, approval, caching, installation and rollback. Only the
// import of a module is the kit's: a fixture factory, or the built code of a
// release loaded from its verified bytes.
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";

import { bindAI } from "./ai.mjs";
import { publish, renderer, root, server } from "./catalog.mjs";
import { guardDatabases } from "./faults.mjs";
import { bindHTTP } from "./http.mjs";
import { createChannels, createTimers, loadHost } from "./runtime.mjs";
import { createPages, openPage } from "./mount.mjs";
import { noWorker, threadWorker } from "./workers.mjs";
import { createTools } from "./tools.mjs";
import { noteReview } from "./note-review.mjs";

function memory() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, String(value)),
    removeItem: (key) => entries.delete(key),
    forget(pattern) {
      for (const key of entries.keys()) {
        if (pattern.test(key)) entries.delete(key);
      }
    },
  };
}

// What plugins and their user keep in localStorage. The approvals and the
// catalog stay, so that the plugins start again.
const deviceData = /^extensions:[^:]*:(plugin:|keybindings$|ai-outcomes$)/;

/** `document` whose body holds what this editor's host shows. */
function editorDocument(document, body) {
  return new Proxy(document, {
    get(target, key) {
      if (key === "body") return body;
      const value = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
}

/** Providers before those that need them. */
function inOrder(manifests) {
  const byId = new Map(manifests.map((manifest) => [manifest.id, manifest]));
  const order = [];
  const seen = new Set();
  const visit = (id) => {
    const manifest = byId.get(id);
    if (!manifest || seen.has(id)) return;
    seen.add(id);
    const needs = {
      ...manifest.optionalDependencies,
      ...manifest.dependencies,
    };
    Object.keys(needs).forEach(visit);
    order.push(id);
  };
  byId.forEach((_manifest, id) => visit(id));
  return order;
}

export async function createProfile({ build, platform, peer }) {
  const catalog = new Map();
  const factories = new Map();
  const localStorage = memory();
  // Only a real web client asks for its session at startup and then stays
  // without plugins offline. A restart here models the clients that start from
  // their cache, so only checks made by a running plugin fail offline.
  let starting = false;
  let databases = newDatabases();
  const request = bindHTTP(peer.http, () => peer.online);

  function newDatabases() {
    return guardDatabases(new IDBFactory(), peer.device);
  }

  async function fetchStub(url, init) {
    // The host itself passes addresses, and ctx.net.fetch a Request.
    if (url instanceof Request) {
      return request(url, init);
    }
    if (url === "/api/auth/session") {
      if (!peer.online && !starting) {
        throw new TypeError("Session offline");
      }
      return Response.json({
        user: peer.account === "local" ? null : { id: peer.account },
      });
    }
    if (!peer.online) {
      throw new TypeError("Catalog offline");
    }
    if (url === root + "index.json") {
      return Response.json([...catalog.values()].map(({ entry }) => entry));
    }
    const [, , id, ...rest] = new URL(url).pathname.split("/");
    const release = catalog.get(id);
    const key = rest.join("/");
    if (!release || !Object.hasOwn(release.files, key)) {
      return new Response(null, { status: 404 });
    }
    return new Response(new Uint8Array(release.files[key]));
  }

  // The host reads these as globals. Each editor has its own.
  const globals = {
    indexedDB: new Proxy(
      {},
      {
        get(_target, key) {
          const value = databases[key];
          return typeof value === "function" ? value.bind(databases) : value;
        },
      },
    ),
    IDBKeyRange,
    localStorage,
    navigator: {
      get onLine() {
        return peer.online;
      },
      // Of the page, or what a test put there, as a plugin finds it too.
      get clipboard() {
        return globalThis.navigator.clipboard;
      },
      get canShare() {
        return globalThis.navigator.canShare;
      },
      get share() {
        return globalThis.navigator.share;
      },
    },
    fetch: fetchStub,
  };
  globals.Worker = peer.worker === "threads" ? threadWorker() : noWorker;
  if (peer.page) {
    globals.document = editorDocument(peer.page.window.document, peer.body);
  }
  const timers = createTimers();
  const channels = createChannels();
  Object.assign(globals, timers.globals, {
    BroadcastChannel: channels.Channel,
  });
  const host = loadHost(build, platform, globals);
  const { Host, accountStorage } = host;
  const unsupported = new Set(peer.unsupported);
  if (!peer.page || peer.worker !== "threads" || !build.isolated)
    unsupported.add("isolated-execution");
  let isolatedDecision;
  const isolatedRuntime = {
    worker() {
      if (unsupported.has("isolated-execution"))
        throw new Error('Use dom: true and worker: "threads" for isolated commands');
      const url = URL.createObjectURL(new Blob([build.isolated]));
      try {
        return new globals.Worker(url, { name: "isolated-program" });
      } finally {
        URL.revokeObjectURL(url);
      }
    },
    async review({ owner, command, output, write, signal }) {
      if (!isolatedDecision || isolatedDecision.id !== owner.extensionId ||
          isolatedDecision.command !== command.id || signal.aborted) return false;
      const ask = isolatedDecision.review;
      const proposal = structuredClone({
        id: owner.extensionId, packageDigest: owner.packageDigest, command: command.id, output, write,
      });
      return (await ask(proposal)) === true && !signal.aborted;
    },
  };

  const tools = createTools(peer, host.prepareAIEdit);
  const reviews = noteReview();
  const storage = accountStorage();
  storage.setAccount(peer.account);
  const catalogSettings = ["web", "mobile"].includes(peer.clientPlatform)
    ? storage
    : localStorage;
  catalogSettings.setItem(host.trustedServerKey, server);
  let runtime;
  let bridge;
  /** What each running plugin got, by ID. */
  let running = new Map();
  let handle;
  let answer = false;
  const asked = [];
  const pages = createPages();

  const entryOf = (id) => {
    peer.check();
    const entry = runtime?.entries.get(id);
    if (!entry) {
      throw new Error(
        id === undefined ? "No active test release" : `${id} is not installed`,
      );
    }
    return entry;
  };
  const installedIds = () =>
    [...catalog.keys()].filter((id) => running.get(id)?.context);
  /** The plugin that `rollback()` without an ID is about. */
  const revised = () => {
    peer.check();
    const ids = [...catalog.keys()];
    const changed = ids.filter((id) => storage.getItem(`rollback:${id}`));
    if (changed.length > 1) {
      throw new Error(
        "Several plugins have an earlier release. Use editor.plugin(id).rollback()",
      );
    }
    const id = changed[0] ?? ids[0];
    if (id === undefined) throw new Error("No active test release");
    return id;
  };
  const first = () => {
    peer.check();
    const [id] = installedIds();
    if (id === undefined) {
      throw new Error("No active test release");
    }
    return id;
  };
  const record = (id) => {
    peer.check();
    const found = running.get(id);
    if (!found) {
      const entry = runtime?.entries.get(id);
      throw new Error(
        entry
          ? `${id} is not active: ${entry.reason ?? entry.status}`
          : "No active test release",
      );
    }
    return found;
  };

  const permissions = {
    get asked() {
      return [...asked];
    },
    answer(value) {
      answer = value;
    },
    set(permission, allowed, id) {
      peer.check();
      const entry = entryOf(id ?? [...catalog.keys()].find((key) => running.has(key)));
      runtime.grants.set(entry, [permission], allowed);
    },
  };

  function stop() {
    tools.detach();
    running = new Map();
    handle = undefined;
    contexts.clear();
    if (runtime) {
      for (const entry of runtime.entries.values()) {
        entry.lifetime.dispose();
      }
      peer.detach();
      runtime.binding.set();
      runtime = undefined;
      bridge = undefined;
      // The next start is as after a reload.
      peer.scripts?.stop(peer);
    }
    peer.body?.replaceChildren();
    if (peer.closed) {
      factories.clear();
      catalog.clear();
    }
  }

  const contexts = new Map();

  // Simulate older clients for feature detection without changing the host's
  // shared feature table, the live 'shared' getter or any other editor.
  function visibleContext(context) {
    if (!peer.unsupported.size) return context;
    const env = Object.getOwnPropertyDescriptors(context.env);
    env.supports.value = (feature) =>
      !peer.unsupported.has(feature) && context.env.supports(feature);
    const descriptors = Object.getOwnPropertyDescriptors(context);
    descriptors.env.value = Object.freeze(
      Object.create(Object.getPrototypeOf(context.env), env),
    );
    return Object.create(Object.getPrototypeOf(context), descriptors);
  }

  function loader(source) {
    const { id } = source.manifest;
    return async (signal) => {
      await source.verifyFiles?.();
      await (source.checkImport ?? source.checkSession)?.();
      source.checkApproval?.();
      signal.throwIfAborted();
      const found = [...(source.hashes ?? [])].find((hash) =>
        factories.has(hash),
      );
      if (!found) {
        throw new Error("Unrecognized test revision");
      }
      const instance = await factories.get(found)();
      signal.throwIfAborted();
      const bound = (name) =>
        typeof instance[name] === "function"
          ? { [name]: instance[name].bind(instance) }
          : {};
      return {
        ...bound("configure"),
        ...bound("migrateSettings"),
        activate(original) {
          const context = visibleContext(original);
          contexts.set(id, context);
          return instance.activate?.(context);
        },
      };
    };
  }

  /** `saved`: as when the app starts without a connection. */
  async function discover(saved) {
    const errors = [];
    const found = await host.discoverSources(
      peer.clientPlatform,
      storage,
      errors,
      {
        version: peer.version,
        featureOverrides: { unsupported },
      },
    );
    peer.check();
    // Offline, the app says that the catalog is the saved one and goes on.
    if ((errors.length && !saved) || !found.sources.length) {
      throw new Error(errors.join("; ") || "No cached release");
    }
    for (const source of found.sources) {
      if (source.manifest.tier !== "isolated") source.load = loader(source);
    }
    return found;
  }

  function createHost(selected) {
    const next = new Host({
      platform: peer.clientPlatform,
      unsupportedFeatures: unsupported,
      isolatedRuntime,
      version: peer.version,
      storage,
      modules: peer.modules,
      // The internals tier. Its services are the app's, which need a page.
      ...(peer.page && {
        services: platform.app.coreServices,
        scopes: platform.app.coreScopes,
        service: (identifier) => peer.service(identifier),
      }),
      ...peer.search,
      databases: async () => platform.databaseViews.databaseExtensions,
      ai: bindAI(
        peer.ai,
        () => peer.online,
        (listener) => {
          peer.onlineListeners.add(listener);
          return () => peer.onlineListeners.delete(listener);
        },
      ),
      askPermission: async ({ permission }) => {
        asked.push(permission);
        return answer;
      },
      ...tools.options,
      reviewNoteScope: reviews.options,
      ...(peer.reviewChange && {
        async confirmChange({ signal, ...proposal }) {
          signal.throwIfAborted();
          const answer = await peer.reviewChange(structuredClone(proposal));
          signal.throwIfAborted();
          return answer === true;
        },
      }),
      setEnabled: (...args) => host.setSourceEnabled(storage, ...args),
    });
    // Nothing draws tabs or pages here. Keep what a view was opened with, for
    // `editor.mount`.
    next.views.showTab = () => {};
    next.views.baseUrl = () => "https://kit.invalid";
    next.views.navigate = (path, at) => {
      const { pathname, search } = new URL(path, next.views.baseUrl());
      const { pluginId, id, ...route } = host.readViewPath(pathname, search);
      openPage(pages, host.viewTab(pluginId, id), route, at);
    };
    next.server = selected;
    next.account = peer.account;
    next.aiAccount = peer.account === "local" ? undefined : peer.account;
    return next;
  }

  /** Activate what is on and not yet running, in the order of dependencies. */
  async function activate() {
    const enabled = [...runtime.entries.values()].filter((entry) =>
      runtime.isOn(entry),
    );
    const failures = new Map();
    const active = new Map();
    for (const id of inOrder(enabled.map((entry) => entry.manifest))) {
      const entry = runtime.entries.get(id);
      if (entry.reason) continue;
      try {
        const exports = await runtime.activate(id);
        if (contexts.has(id) || entry.manifest.tier === "isolated") {
          active.set(id, { context: contexts.get(id), exports });
        }
      } catch (error) {
        failures.set(id, error);
      }
    }
    peer.check();
    running = active;
    await refreshDocument();
    return failures;
  }

  async function refreshDocument() {
    const [id] = installedIds();
    handle = undefined;
    if (id !== undefined) {
      const { context } = running.get(id);
      // A scoped renderer has no implicit note handle, even after approval.
      if ("scopedNotes" in context) return;
      try {
        handle = await context.docs.current();
      } catch (error) {
        handle = { error };
      }
    }
    peer.check();
  }

  function problem(id, failures) {
    const entry = runtime.entries.get(id);
    if (!entry) {
      return runtime.errors.join("; ") || `Invalid manifest: ${id}`;
    }
    const failure = failures.get(id);
    const message = failure && (failure.message || String(failure));
    if (!entry.source.enabled)
      return message || entry.reason || "Approval required";
    return entry.reason || message;
  }

  function check(ids, failures) {
    for (const id of ids) {
      const found = problem(id, failures);
      if (found) throw new Error(found);
    }
  }

  async function approve(ids) {
    const manifests = ids.flatMap(
      (id) => runtime.entries.get(id)?.manifest ?? [],
    );
    const failures = new Map();
    for (const id of inOrder(manifests)) {
      if (runtime.entries.get(id).source.enabled) continue;
      try {
        await runtime.enable(id, true);
      } catch (error) {
        failures.set(id, error);
      }
    }
    return failures;
  }

  /**
   * Start the host anew, as after a reload. Then `ids` must run, if given.
   * `install` also approves them first.
   */
  async function boot(options) {
    const before = starting;
    starting = true;
    try {
      await start(options);
    } finally {
      starting = before;
    }
  }

  async function start({ action = "restart", ids } = {}) {
    peer.check();
    const expected = ids ?? [...running.keys()];
    const { sources, server: selected } = await discover(
      action === "restart" && !peer.online,
    );
    // Keep an active editor usable if Settings has no earlier revision.
    // Discover again because an install can change the cached alternate.
    if (action === "rollback") {
      const source = sources.find(
        ({ manifest }) => manifest.id === expected[0],
      );
      if (source?.alternate?.action !== "Roll back") {
        throw new Error("No previous release");
      }
    }
    stop();
    runtime = createHost(selected);
    peer.scripts?.start(peer);
    bridge = peer.attach(runtime, host);
    tools.bind(runtime);
    await runtime.load(sources);
    peer.check();
    if (action === "rollback") {
      await runtime.changeRevision(expected[0]);
      return boot({ ids: expected });
    }
    let refused = new Map();
    if (action === "install") {
      refused = await approve(ids);
      // The new release needs a reload, or one that waits for a plugin of this
      // install was left out when the app loaded.
      const waiting = (entry) =>
        entry.source.enabled &&
        !runtime.isOn(entry) &&
        ids.some(
          (id) =>
            entry.manifest.dependencies?.[id] ||
            entry.manifest.optionalDependencies?.[id],
        );
      if (
        ids.some(
          (id) => runtime.entries.get(id)?.status === "pending reload",
        ) ||
        (!refused.size && [...runtime.entries.values()].some(waiting))
      ) {
        return boot({ ids });
      }
    }
    await runtime.start();
    peer.check();
    // Plugins can have registered block types or services of their own while
    // they were configured.
    bridge = peer.reopen() ?? bridge;
    const failures = await activate();
    check(expected, new Map([...refused, ...failures]));
  }

  let busy = false;
  async function transition(action) {
    peer.check();
    if (busy) {
      throw new Error("Test profile is busy");
    }
    busy = true;
    try {
      return await action();
    } finally {
      busy = false;
      if (peer.closed) {
        stop();
      }
    }
  }

  async function install(releases, options = {}) {
    if (!peer.online) {
      throw new Error("Catalog offline");
    }
    const previous = new Map(catalog);
    const next = [releases]
      .flat()
      .map((release) => publish(release, peer.shared));
    if (!next.length) return;
    const ids = next.map(({ id }) => id);
    if (new Set(ids).size !== ids.length) {
      throw new Error("Each release of an install needs its own plugin ID");
    }
    for (const release of next) {
      if (options.corrupt) {
        const file = release.create ? renderer : "dist/program.json";
        release.files[file] = Buffer.concat([
          release.files[file],
          Buffer.from(" changed"),
        ]);
      }
      if (release.create) factories.set(release.hash, release.create);
      catalog.set(release.id, release);
    }
    // What a server lists is not installed until the user says so.
    if (options.enable === false) {
      return boot({ ids: [...running.keys()] });
    }
    const approvals = new Map(
      ids.map((id) => [id, storage.getItem(`enabled:${id}`)]),
    );
    try {
      await boot({ action: "install", ids });
    } catch (reason) {
      stop();
      // A rejected download is withdrawn by the fixture server. Refresh the
      // real catalog cache before an offline restart. If activation failed
      // *after* approval, leave the bad release available for an explicit
      // rollback, just like Settings.
      if (!peer.closed) {
        const rejected = ids.filter(
          (id) => storage.getItem(`enabled:${id}`) === approvals.get(id),
        );
        for (const id of rejected) {
          if (previous.has(id)) catalog.set(id, previous.get(id));
          else catalog.delete(id);
        }
        if (catalog.size && peer.online) {
          await boot({ ids: [] }).catch((error) => {
            if (rejected.length) throw error;
          });
        }
      }
      throw reason;
    }
  }

  async function change(id, action) {
    entryOf(id);
    await action();
    peer.check();
    // Dependents can have stopped with it.
    for (const [other] of running) {
      if (!runtime.isOn(runtime.entries.get(other))) {
        running.delete(other);
        contexts.delete(other);
      }
    }
  }

  function rendererContext(id, scoped = false) {
    if (entryOf(id).manifest.tier === "isolated")
      throw new Error("An isolated program has no in-page context");
    const { context } = record(id);
    if ("scopedNotes" in context && !scoped)
      throw new Error("Use scopedContext for a notes.scoped release");
    if (scoped && !("scopedNotes" in context))
      throw new Error("Expected a notes.scoped release");
    return context;
  }

  function plugin(id) {
    peer.check();
    if (!catalog.has(id)) {
      throw new Error(`${id} is not installed`);
    }
    return {
      id,
      get manifest() {
        return entryOf(id).manifest;
      },
      /** As in Settings: "active", "disabled", "blocked", "failed" and so on. */
      get status() {
        return entryOf(id).status;
      },
      /** Why it does not run. */
      get reason() {
        return entryOf(id).reason;
      },
      get context() {
        return rendererContext(id);
      },
      get scopedContext() {
        return rendererContext(id, true);
      },
      reviewNotes(review) {
        const context = rendererContext(id, true);
        if (!peer.page) throw new Error("Use dom: true to review notes");
        return reviews.register(id, context.signal, review);
      },
      async runIsolated(command, review) {
        const entry = entryOf(id);
        if (entry.manifest.tier !== "isolated" ||
            runtime.commandOwner(command) !== entry || typeof review !== "function")
          throw new Error("Expected an installed isolated command and a review callback");
        if (isolatedDecision) throw new Error("An isolated command is pending");
        isolatedDecision = { id, command, review };
        try {
          await runtime.execute(command);
        } finally {
          isolatedDecision = undefined;
        }
      },
      get exports() {
        return record(id).exports;
      },
      /** Turn it on in the running editor, as Settings does. */
      enable: () =>
        transition(async () => {
          await change(id, () => runtime.enable(id, true));
          if (entryOf(id).status === "pending reload") {
            return boot({ ids: [...running.keys(), id] });
          }
          bridge = peer.reopen() ?? bridge;
          const failures = await activate();
          check([id], failures);
        }),
      /** Also stops those that need it. */
      disable: () =>
        transition(() => change(id, () => runtime.enable(id, false))),
      /** Uninstall it and delete its data on this device. */
      remove: () =>
        transition(() => change(id, () => runtime.removeCatalogPlugin(id))),
      rollback: () => transition(() => boot({ action: "rollback", ids: [id] })),
    };
  }

  return {
    tools: tools.api,
    navigated: () => {
      tools.navigate();
      return refreshDocument();
    },
    cancelTools: () => tools.cancel(),
    permissions,
    plugin,
    host,
    pages,
    get runtime() {
      return runtime;
    },
    get bridge() {
      return bridge;
    },
    get context() {
      return rendererContext(first());
    },
    get scopedContext() {
      return rendererContext(first(), true);
    },
    get doc() {
      rendererContext(first());
      if (handle?.error) throw handle.error;
      return handle;
    },
    get exports() {
      return record(first()).exports;
    },
    install: (releases, options) =>
      transition(() => install(releases, options)),
    restart: () => transition(() => boot()),
    rollback: () =>
      transition(() => boot({ action: "rollback", ids: [revised()] })),
    /**
     * As a browser that deleted the site's data while the app was closed.
     * `lose` deletes what is kept outside the plugin profile.
     */
    evict: (lose) =>
      transition(async () => {
        const ids = [...running.keys()];
        stop();
        databases = newDatabases();
        localStorage.forget(deviceData);
        lose();
        if (catalog.size) await boot({ ids });
      }),
    close() {
      stop();
      timers.clear();
      channels.close();
    },
  };
}
