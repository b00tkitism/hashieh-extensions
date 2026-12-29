// The real extension host and the parts of AFFiNE that it works on. A released
// package has them in dist/. `checkout` builds them from a host developer's
// sources instead.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { builtinModules, createRequire } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { useUndoOfApp, Y } from "./yjs.mjs";

const require = createRequire(import.meta.url);
const published = resolve(import.meta.dirname, "dist");
const builds = new Map();

const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function readPublished() {
  let info;
  try {
    info = JSON.parse(await readFile(join(published, "host.json"), "utf8"));
  } catch (cause) {
    throw new Error(
      "This copy of @hashieh-ext/test-kit has no host. Install a released package, or pass checkout to createWorkspace.",
      { cause },
    );
  }
  const scripts = {};
  for (const [name, hash] of Object.entries(info.sha256)) {
    scripts[name] = await readFile(join(published, name));
    if (digest(scripts[name]) !== hash) {
      throw new Error(
        `@hashieh-ext/test-kit: dist/${name} is damaged. Install the package again.`,
      );
    }
  }
  return { scripts, info };
}

async function fromCheckout(checkout) {
  const bundler = join(checkout, "tools/extensions/bundle-test-host.mjs");
  const { bundleTestHost } = await import(pathToFileURL(bundler));
  return bundleTestHost(checkout);
}

/** The host of a release, or of a checkout. Built once for each process. */
export function loadBuild(checkout) {
  const key = checkout === undefined ? "" : resolve(checkout);
  let build = builds.get(key);
  if (!build) {
    build = (key ? fromCheckout(key) : readPublished()).then(
      ({ scripts, info }) => {
        const text = (name) => Buffer.from(scripts[name]).toString();
        useUndoOfApp(evaluate(text("undo.cjs"), external, {}));
        return {
          info,
          platform: text("platform.cjs"),
          host: text("host.cjs"),
          isolated:
            scripts["isolated-program.js"] && text("isolated-program.js"),
        };
      },
    );
    builds.set(key, build);
    build.catch(() => builds.delete(key));
  }
  return build;
}

const builtins = new Set(builtinModules);

function external(id) {
  // One Yjs for the host, the store, plugins and the tests that import it.
  if (id === "yjs") return Y;
  if (id === "lottie-web") return {};
  if (id.startsWith("node:") || builtins.has(id.split("/")[0]))
    return require(id);
  throw new Error(`The test host needs ${id}`);
}

// Reuse compiled code for a given build. Evaluate it afresh with each
// editor's own storage, globals and imports. Keeping a module instance here
// would leak the previous editor, its credentials and its page.
const compiled = new WeakMap();
function evaluate(text, resolveModule, globals, build, script) {
  const module = { exports: {} };
  const names = Object.keys(globals);
  const scripts = (build && compiled.get(build)) ?? new Map();
  const key = JSON.stringify([script, names]);
  let evaluateScript = scripts.get(key);
  if (!evaluateScript) {
    evaluateScript = new Function(
      "module",
      "exports",
      "require",
      ...names,
      text,
    );
    if (build) {
      scripts.set(key, evaluateScript);
      compiled.set(build, scripts);
    }
  }
  evaluateScript(
    module,
    module.exports,
    resolveModule,
    ...Object.values(globals),
  );
  return module.exports;
}

/**
 * Channels between the windows of one device: what a script posts reaches no
 * other editor or workspace. They do not keep a finished test running, and
 * closing them frees what listens on them.
 */
export function createChannels() {
  const scope = crypto.randomUUID();
  const open = new Set();
  let closed = false;
  class Channel extends BroadcastChannel {
    #gone = false;

    constructor(name) {
      super(`${scope}:${name}`);
      this.unref();
      if (closed) this.end();
      else open.add(this);
    }

    end() {
      this.#gone = true;
      super.close();
    }

    // What still runs after its editor is gone tells nobody.
    postMessage(message) {
      if (!this.#gone) super.postMessage(message);
    }

    close() {
      open.delete(this);
      super.close();
    }
  }
  return {
    Channel,
    close() {
      closed = true;
      for (const channel of open) channel.end();
      open.clear();
    },
  };
}

const platforms = new WeakMap();

/**
 * Timers of a script, so that none fires once its editor or page is gone. A
 * debounced task of the host would then find no `window`.
 */
export function createTimers() {
  const pending = new Set();
  const start =
    (begin, once) =>
    (run, delay, ...args) => {
      const timer = begin(
        (...given) => {
          if (once) pending.delete(timer);
          run(...given);
        },
        delay,
        ...args,
      );
      pending.add(timer);
      return timer;
    };
  const stop = (end) => (timer) => {
    pending.delete(timer);
    end(timer);
  };
  return {
    globals: {
      setTimeout: start(setTimeout, true),
      clearTimeout: stop(clearTimeout),
      setInterval: start(setInterval, false),
      clearInterval: stop(clearInterval),
    },
    clear() {
      for (const timer of pending) clearTimeout(timer);
      pending.clear();
    },
  };
}

/**
 * What a page loads once. A DOM, if there is one, has to be there first, so it
 * has scripts of its own. Without one, the process is the page. Loading the
 * same script twice would define its elements twice.
 */
export function loadPlatform(build, page = globalThis) {
  let loaded = platforms.get(page);
  if (!loaded) {
    loaded = new Map();
    platforms.set(page, loaded);
  }
  const key = build.info.sha256["platform.cjs"];
  let entry = loaded.get(key);
  if (!entry) {
    const timers = createTimers();
    const platform = evaluate(
      build.platform,
      external,
      {
        BroadcastChannel: createChannels().Channel,
        ...timers.globals,
      },
      build,
      "platform",
    );
    entry = { platform, timers };
    loaded.set(key, entry);
  }
  return entry.platform;
}

/**
 * End the timers of the scripts of a page whose workspaces are all gone. The
 * scripts stay loaded for the next one.
 */
export function stopPlatform(page) {
  for (const { timers } of platforms.get(page)?.values() ?? []) timers.clear();
}

/** The host for one editor, with that editor's storage and network. */
export function loadHost(build, platform, globals) {
  const resolveModule = (id) =>
    Object.hasOwn(platform.deps, id) ? platform.deps[id]() : external(id);
  return evaluate(build.host, resolveModule, globals, build, "host");
}
