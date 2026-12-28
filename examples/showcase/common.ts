import { PluginError } from "@hashieh-ext/api";
import type {
  Disposable,
  DocHandle,
  Permission,
  PluginContext,
  Workspace,
} from "@hashieh-ext/api";

export const PLUGIN = "org.affine.showcase";
export const PLAYGROUND = "Showcase playground";
export const VIEW = "showcase.home";
export const COMMAND = "showcase.open";
export const SIDEBAR = "showcase.sidebar";

/** One feature demonstration. Add new ones to the area file that fits. */
export interface Demo {
  id: string;
  title: string;
  /** One plain sentence for someone who does not read code. */
  sentence: string;
  /** Asked for before `run`, while the click still counts. */
  needs?: Permission[];
  /** SDK members that `run` really uses; test/showcase.test.mjs checks them. */
  covers: string[];
  run(t: Tools): unknown;
}

export interface Area {
  id: string;
  title: string;
  demos: Demo[];
}

export interface Tools {
  readonly ctx: PluginContext;
  /** Aborted by Clean up and when the panel closes. */
  readonly signal: AbortSignal;
  /** Show one line of result. */
  say(text: string): void;
  /** Where widgets made by this demo go. */
  readonly out: HTMLElement;
  /** Say that the demo shows a note in place of the panel. */
  leaving(): void;
  /** Keep something alive until Clean up. */
  keep<T extends Disposable>(value: T): T;
}

/** A demo that cannot run here. It still counts as shown. */
export class CannotRun extends Error {}
export const cannot = (reason: string): never => {
  throw new CannotRun(reason);
};

export const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Text and plain values as one short line. */
export function show(value: unknown): string {
  let text: string;
  if (typeof value === "string") {
    text = value;
  } else {
    text = JSON.stringify(value) ?? String(value);
  }
  return text.length > 300 ? text.slice(0, 297) + "..." : text;
}

/** What Clean up has to remove again. */
export interface Made {
  playground?: string;
  docs: string[];
  tags: string[];
  properties: string[];
  folders: string[];
  collections: string[];
  secrets: string[];
  local: string[];
}
export type MadeList = Exclude<keyof Made, "playground">;

const emptyMade = (): Made => ({
  docs: [],
  tags: [],
  properties: [],
  folders: [],
  collections: [],
  secrets: [],
  local: [],
});

let made: Made | undefined;

export function madeHere(ctx: PluginContext): Made {
  made ??= {
    ...emptyMade(),
    ...(ctx.permissions.has("storage")
      ? (ctx.storage.device.get("made") as Partial<Made> | undefined)
      : undefined),
  };
  return made;
}

export function saveMade(ctx: PluginContext) {
  if (made && ctx.permissions.has("storage")) {
    ctx.storage.device.set("made", JSON.parse(JSON.stringify(made)));
  }
}

export function forgetMade(ctx: PluginContext) {
  made = emptyMade();
  saveMade(ctx);
}

/** Remember an item so that Clean up removes it. */
export function track(ctx: PluginContext, list: MadeList, id: string) {
  const items = madeHere(ctx)[list];
  if (!items.includes(id)) {
    items.push(id);
    saveMade(ctx);
  }
}

export async function need(ctx: PluginContext, ...permissions: Permission[]) {
  for (const permission of permissions) {
    if (
      !ctx.permissions.has(permission) &&
      !(await ctx.permissions.request(permission))
    ) {
      cannot(`You did not allow "${permission}", which this needs.`);
    }
  }
}

export function workspace(ctx: PluginContext): Workspace {
  return ctx.workspaces.current ?? cannot("No workspace is open.");
}

/** The id of the note that the showcase made for itself, if it still exists. */
export function playgroundId(ctx: PluginContext): string | undefined {
  const id = madeHere(ctx).playground;
  const ws = ctx.workspaces.current;
  if (!id || !ws) {
    return undefined;
  }
  try {
    return ctx.docs.list(ws).includes(id) ? id : undefined;
  } catch (error) {
    // Hosts without a note list, such as the test kit, keep the one they have.
    if (error instanceof PluginError && error.code === "unavailable") {
      return id;
    }
    throw error;
  }
}

const starter = [
  { flavour: "affine:paragraph" as const, text: "A note to try things in." },
  { flavour: "affine:paragraph" as const, text: "Nothing else is changed." },
];

/** Make the playground note unless it exists, and return its id. */
export async function ensurePlayground(ctx: PluginContext): Promise<string> {
  await need(ctx, "workspace.write", "storage");
  const existing = playgroundId(ctx);
  if (existing) {
    return existing;
  }
  const ws = workspace(ctx);
  const id = await ctx.docs.create(ws, { title: PLAYGROUND, blocks: starter });
  madeHere(ctx).playground = id;
  track(ctx, "docs", id);
  return id;
}

/**
 * The playground, loaded without opening it. In a host that cannot make notes
 * (the test kit), the one open test note stands in for it.
 */
export async function playground(ctx: PluginContext): Promise<DocHandle> {
  try {
    const id = await ensurePlayground(ctx);
    return await ctx.docs.get(workspace(ctx), id);
  } catch (error) {
    if (error instanceof PluginError && error.code === "unavailable") {
      const open = await ctx.docs.current();
      if (open && !ctx.workspaces.current?.name) {
        madeHere(ctx).playground = open.id;
        return open;
      }
    }
    throw error;
  }
}

/**
 * Show the playground, for demos that need it on screen. On the desktop it
 * opens beside the panel. Elsewhere it takes the panel's place.
 */
export async function openPlayground(
  t: Tools,
  mode: "page" | "edgeless" = "page",
): Promise<DocHandle> {
  const { ctx } = t;
  const id = (await playground(ctx)).id;
  let doc = await ctx.docs.current();
  if (doc?.id !== id || mode === "edgeless") {
    const beside = ctx.env.platform === "desktop";
    ctx.docs.open(workspace(ctx), id, {
      at: beside ? "beside" : "active",
      mode,
    });
    if (!beside) {
      t.leaving();
    }
  }
  for (let attempt = 0; attempt < 80; attempt++) {
    doc = await ctx.docs.current();
    if (doc?.id === id && doc.ready) {
      return doc;
    }
    await wait(100);
  }
  return cannot(`Open the note "${PLAYGROUND}" and try again.`);
}

/** Change a note as one Undo step. */
export function change<T>(doc: DocHandle, edit: () => T): T {
  let result: T | undefined;
  doc.transact(() => {
    result = edit();
  });
  return result as T;
}

/** The first paragraph of the playground, added if the user removed all. */
export function paragraph(doc: DocHandle): string {
  const found = doc.blocks().find((b) => b.flavour === "affine:paragraph");
  if (found) {
    return found.id;
  }
  const note = doc.blocks().find((b) => b.flavour === "affine:note");
  return note
    ? change(doc, () =>
        doc.insertBlock(note.id, {
          flavour: "affine:paragraph",
          text: "Line",
        }),
      )
    : cannot("The playground has no place for text.");
}

/** The block that new lines of the playground go into. */
export function noteBlock(doc: DocHandle): string {
  return doc.parent(paragraph(doc)) ?? cannot("The playground has no body.");
}
