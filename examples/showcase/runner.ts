import { PluginError } from "@hashieh-ext/api";
import type { Disposable, PluginContext } from "@hashieh-ext/api";

import { areas } from "./areas";
import {
  CannotRun,
  forgetMade,
  madeHere,
  need,
  show,
  VIEW,
  workspace,
  type Demo,
  type Tools,
} from "./common";

export type Status = "worked" | "failed" | "cannot";
export interface Result {
  status: Status;
  text: string;
}

// Errors that mean "not here", not "broken": no AI provider, no internet, a
// refused permission, or a host that does not have the service.
const notHere = new Set([
  "unavailable",
  "offline",
  "permission_denied",
  "missing_capability",
  "not_downloaded",
]);

const kept: Disposable[] = [];
const marks = new Map<string, Status>();
const outputs = new Map<string, HTMLElement>();
let stop = new AbortController();

/** Where a demo's last result is, to show it again. */
export const shownBy = (id: string) => outputs.get(id);

const left = new Set<string>();
/** The last "back to the showcase" message, gone when the next demo starts. */
let notice: Disposable | undefined;

export function findDemo(id: string): Demo | undefined {
  return areas.flatMap((area) => area.demos).find((demo) => demo.id === id);
}

/** The entries on screen, told when a demo's mark changes. */
export const painters = new Map<string, (status: Status) => void>();

export function markOf(ctx: PluginContext, id: string): Status | undefined {
  if (!marks.size && ctx.permissions.has("storage")) {
    const saved = ctx.storage.device.get("marks") as
      | Record<string, Status>
      | undefined;
    for (const [key, value] of Object.entries(saved ?? {})) {
      marks.set(key, value);
    }
  }
  return marks.get(id);
}

function mark(ctx: PluginContext, id: string, status: Status) {
  markOf(ctx, id);
  marks.set(id, status);
  painters.get(id)?.(status);
  if (ctx.permissions.has("storage")) {
    ctx.storage.device.set("marks", Object.fromEntries(marks));
  }
}

/** Run one demo. It never throws: the result says what happened. */
export async function runDemo(
  ctx: PluginContext,
  id: string,
  out: HTMLElement,
): Promise<Result> {
  const demo = findDemo(id);
  if (!demo) {
    return { status: "failed", text: `There is no demo "${id}".` };
  }
  notice?.dispose();
  const lines: string[] = [];
  const log = document.createElement("div");
  const extra = document.createElement("div");
  log.className = "ba-show-log";
  out.replaceChildren(log, extra);
  outputs.set(id, out);
  const say = (text: string) => {
    lines.push(text);
    const line = document.createElement("p");
    line.textContent = text;
    log.append(line);
  };
  const tools: Tools = {
    ctx,
    signal: AbortSignal.any([ctx.signal, stop.signal]),
    out: extra,
    say,
    leaving: () => left.add(id),
    keep(value) {
      kept.push(value);
      return value;
    },
  };
  let status: Status = "worked";
  try {
    if (demo.needs) {
      await need(ctx, ...demo.needs);
    }
    const answer = await demo.run(tools);
    if (answer !== undefined) {
      say(show(answer));
    }
  } catch (error) {
    // What a browser refuses, or what you closed yourself.
    const refused =
      error instanceof DOMException &&
      ["AbortError", "NotAllowedError", "SecurityError"].includes(error.name);
    if (refused) {
      status = "cannot";
      say(`Cannot run here: ${(error as Error).message}`);
    } else if (error instanceof CannotRun) {
      status = "cannot";
      say(`Cannot run here: ${error.message}`);
    } else if (error instanceof PluginError && notHere.has(error.code)) {
      status = "cannot";
      say(`Cannot run here: ${error.message} (${error.code})`);
    } else {
      status = "failed";
      const code = error instanceof PluginError ? ` (${error.code})` : "";
      say(`It did not work: ${(error as Error)?.message ?? error}${code}`);
      ctx.log.warn(id, error);
    }
  }
  mark(ctx, id, status);
  // The demo showed a note instead of the panel: say how it went there.
  if (left.delete(id)) {
    notice = ctx.ui.notify(`${demo.title}: ${lines.at(-1) ?? "done"}`, {
      durationMs: null,
      action: {
        label: "Back to the showcase",
        run: () => ctx.ui.views.open(VIEW),
      },
    });
  }
  return { status, text: lines.join("\n") };
}

/** Stop everything that demos started and remove everything they made. */
export async function cleanUp(ctx: PluginContext): Promise<string> {
  stop.abort();
  stop = new AbortController();
  for (const item of kept.splice(0).reverse()) {
    item.dispose();
  }
  const made = madeHere(ctx);
  const problems: string[] = [];
  const attempt = async (work: () => unknown) => {
    try {
      await work();
    } catch (error) {
      problems.push((error as Error).message);
    }
  };
  if (ctx.workspaces.current) {
    const ws = workspace(ctx);
    for (const id of made.folders) {
      await attempt(() => ctx.folders.remove(ws, id, { recursive: true }));
    }
    for (const id of made.collections) {
      await attempt(() => ctx.collections.remove(ws, id));
    }
    for (const id of made.docs) {
      await attempt(() => ctx.docs.trash(ws, id));
    }
    for (const id of made.tags) {
      await attempt(() => ctx.tags.remove(ws, id));
    }
    for (const id of made.properties) {
      await attempt(() => ctx.properties.remove(ws, id));
    }
  }
  for (const key of made.secrets) {
    await attempt(() => ctx.secrets.delete(key));
  }
  for (const name of made.local) {
    await attempt(() => ctx.storage.local.drop(name));
  }
  if (ctx.permissions.has("storage")) {
    const { device, user, workspace: shared } = ctx.storage;
    for (const store of [device, user, shared]) {
      await attempt(() => store.canWrite && store.clear());
    }
  }
  const notes = made.docs.length;
  forgetMade(ctx);
  marks.clear();
  outputs.clear();
  return problems.length
    ? `Cleaned up, except: ${problems.join("; ")}`
    : `Removed everything the showcase made. ${notes} note(s) are in the trash.`;
}
