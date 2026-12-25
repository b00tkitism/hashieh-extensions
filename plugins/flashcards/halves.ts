import type {
  Disposable,
  DocHandle,
  Json,
  PluginContext,
  Workspace,
} from "@affine-ext/api";
import { createEmptyCard } from "ts-fsrs";
import { errorText } from "../../shared/ui";
import type { Cloze } from "./content";
import { isAsked } from "./lines";
import {
  cardKey,
  identity,
  keptCards,
  keptEntries,
  placeOf,
  readDeck,
  readOnly,
  replaceCard,
  type Card,
  type Deck,
} from "./schedules";

// A card is in two documents: its question beside the line in the note, and its
// place and schedule in the workspace, which finds it without opening notes.
// One can stay without the other: the server refused it, the browser was closed
// in between, or an earlier version of the note is back. The rule for that: the
// note decides, and nothing is ever deleted. A question without its entry gets
// it again. An entry without a question waits, is not shown, and has everything
// that was learned when the question comes back.

export type Question = {
  question?: string;
  cloze?: Cloze;
  children?: boolean;
  prompt?: string;
  answer?: string;
  /** The text of the line that the answer belongs to. */
  answerSource?: string;
};
/** With its place, because a copy of the line takes its records along. */
type Saved = Question & Pick<Card, "doc" | "block"> & { created: string };
type Records = ReturnType<DocHandle["records"]>;
type Context = Pick<PluginContext, "storage">;

const fields = [
  "question",
  "cloze",
  "children",
  "prompt",
  "answer",
  "answerSource",
] as const;
const whole = "card:";
const unfinished = "saving:";

/** How long the other half may take to arrive. */
const patience = 5000;

// Two people can make a card from one line while they are apart. Each field
// above merges on its own, and would mix them. So every card is there as a
// whole too, and the question, of which one wins, says which it is. The fields
// alone are cards of versions before 1.9, or changes made with one.
function versions(records: Records) {
  return Object.entries(records.entries())
    .filter(([name]) => name.startsWith(whole))
    .map(([name, value]) => ({ name, card: value as unknown as Saved }))
    .filter(({ card }) => card?.question)
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

function current(records: Records) {
  const question = records.get("question");
  return versions(records).find(({ card }) => card.question === question);
}

export function readQuestion(records: Records): Question {
  return current(records)?.card ?? (records.entries() as Question);
}

/** What others asked about this line at the same time. */
export function otherQuestions(records: Records) {
  const shown = current(records)?.name;
  return shown === undefined
    ? []
    : versions(records).filter(({ name }) => name !== shown);
}

/** Call it inside `transact`. */
export function showQuestion(records: Records, question: Question) {
  for (const field of fields) {
    const value = question[field];
    if (value !== undefined) {
      records.set(field, value as Json);
    } else if (records.get(field) !== undefined) {
      records.delete(field);
    }
  }
}

/** Replaces the question that is shown. Call it inside `transact`. */
export function writeQuestion(
  doc: DocHandle,
  block: string,
  question: Question,
  created: string,
) {
  const records = doc.records(block);
  const name =
    current(records)?.name ??
    `${whole}${created}-${Math.random().toString(36).slice(2)}`;
  showQuestion(records, question);
  const card: Saved = { ...question, doc: doc.id, block, created };
  records.set(name, JSON.parse(JSON.stringify(card)) as Json);
}

/** Call it inside `transact`. */
export function clearQuestion(records: Records) {
  showQuestion(records, {});
  versions(records).forEach(({ name }) => records.delete(name));
}

/** Forget what others asked about this line. Call it inside `transact`. */
export function keepShown(records: Records) {
  otherQuestions(records).forEach(({ name }) => records.delete(name));
}

/** Whether the question is the one of this entry. */
function belongs(records: Records, { created = "", whole }: Card) {
  return (
    versions(records).some(({ card }) => card.created === created) ||
    // Older versions do not save which card a question is of.
    (!whole && !current(records))
  );
}

/**
 * Give questions of these lines their entry in the workspace. `done` has those
 * that got one before, so that two devices cannot go on without end. Returns
 * lines whose card may be the one of another line.
 */
export function addEntries(
  ctx: Context,
  doc: DocHandle,
  blocks: Iterable<string>,
  done = new Map<string, string>(),
) {
  const strays: string[] = [];
  if (readOnly(ctx, doc)) {
    return strays;
  }
  const storage = ctx.storage.workspace;
  const deck = readDeck(storage);
  for (const block of blocks) {
    const key = cardKey(doc.id, block);
    const records = doc.block(block) && doc.records(block);
    if (!records?.get("question")) {
      done.delete(key);
      continue;
    }
    if (deck[key] && belongs(records, deck[key])) {
      continue;
    }
    const card =
      keptCards(storage, key).find((card) => belongs(records, card)) ??
      newCard(records, doc.id, block);
    if (!card) {
      strays.push(block);
      continue;
    }
    const id = identity(key, card);
    if (done.get(key) !== id) {
      done.set(key, id);
      replaceCard(storage, key, card);
    }
  }
  return strays;
}

function newCard(records: Records, doc: string, block: string) {
  const made = [current(records), ...versions(records)].find(
    (version) => version?.card.doc === doc && version.card.block === block,
  );
  if (made) {
    const { created } = made.card;
    // A card of a version before 1.8 has no date.
    const state = createEmptyCard(created ? new Date(created) : new Date());
    const card: Card = { doc, block, state, whole: true };
    return created ? { ...card, created } : card;
  }
}

/** Lines that were made from others on this device, with their original. */
type Moves = Map<string, string>;

/** The card that came to this line with its text. */
function origin(records: Records, deck: Deck, key: string, moves: Moves) {
  const places = versions(records).map(({ card }) =>
    cardKey(card.doc, card.block),
  );
  const passed = new Set([key]);
  for (let at = moves.get(key); at && !passed.has(at); at = moves.get(at)) {
    passed.add(at);
    places.push(at);
  }
  return places.find((at) => deck[at] && belongs(records, deck[at]));
}

/**
 * The app gives a line another ID when it becomes a list or a heading, and when
 * it is cut and pasted. Its card goes along, unless the old line is still there
 * too, because then this one is a copy. The entry of the old line stays, for
 * Undo.
 */
async function adopt(
  ctx: Pick<PluginContext, "storage" | "docs" | "env">,
  ws: Workspace,
  doc: DocHandle,
  block: string,
  moves: Moves,
) {
  const storage = ctx.storage.workspace;
  const key = cardKey(doc.id, block);
  const find = () => {
    const deck = readDeck(storage);
    const from =
      isAsked(doc, block) && !readOnly(ctx, doc)
        ? origin(doc.records(block), deck, key, moves)
        : undefined;
    if (from === undefined || from === key) {
      return;
    }
    const id = identity(from, deck[from]);
    const isSame = ([at, card]: [string, Card]) => identity(at, card) === id;
    const lines = Object.entries(deck).filter(isSame);
    const last = [...lines, ...keptEntries(storage).filter(isSame)]
      .sort(([, a], [, b]) => ((a.moved ?? "") > (b.moved ?? "") ? -1 : 1))
      .at(0)!;
    return { id, lines, last };
  };
  const found = find();
  for (const [, card] of found?.lines ?? []) {
    if (await isThere(ctx, ws, doc, card)) {
      return;
    }
  }
  const now = find();
  // The user may have removed it where it was last, or gone on meanwhile.
  if (!now || now.id !== found!.id || !now.lines.includes(now.last)) {
    return;
  }
  const [, card] = now.last;
  replaceCard(storage, key, {
    ...card,
    doc: doc.id,
    block,
    first: now.id.slice(0, now.id.lastIndexOf("|")),
    moved: new Date().toISOString(),
  });
}

/** Also true if this device cannot tell. */
async function isThere(
  ctx: Pick<PluginContext, "docs" | "env">,
  ws: Workspace,
  open: DocHandle,
  { doc, block }: Card,
) {
  if (doc === open.id) {
    return isAsked(open, block);
  }
  if (!ctx.env.supports("doc-reads") || !ctx.docs.list(ws).includes(doc)) {
    return true;
  }
  try {
    const options = { records: true };
    const found = await ctx.docs.readBlocks(ws, doc, [block], options);
    return (
      !found || found.some((line) => line.text.trim() && line.records?.question)
    );
  } catch {
    return true;
  }
}

/** Bring the cards of these lines in order. */
export async function completeCards(
  ctx: Pick<PluginContext, "storage" | "docs" | "env">,
  ws: Workspace,
  doc: DocHandle,
  blocks: Iterable<string>,
  moves: Moves = new Map(),
  done?: Map<string, string>,
) {
  for (const block of addEntries(ctx, doc, blocks, done)) {
    await adopt(ctx, ws, doc, block, moves);
  }
}

/** Apply the rule to a note while it is on screen. */
export function keepWhole(
  ctx: Pick<PluginContext, "storage" | "docs" | "env" | "log">,
  ws: Workspace,
  doc: DocHandle,
  moves: Moves,
): Disposable {
  const done = new Map<string, string>();
  const lines = new Set(doc.blocks().map(({ id }) => id));
  let timer: ReturnType<typeof setTimeout>;
  let isOver = false;
  const run = (ids: string[]) => {
    if (!isOver) {
      completeCards(ctx, ws, doc, ids, moves, done).catch((error) => {
        if (!isOver) {
          ctx.log.error(error);
        }
      });
    }
  };
  const check = (delay = patience) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const ids = [...lines];
      lines.clear();
      run(ids);
    }, delay);
  };
  const subscriptions = [
    doc.onDidChange(({ added, changed, source, transfers = [] }) => {
      const ids = [...added, ...changed];
      for (const id of ids) {
        lines.add(id);
        if (!doc.block(id) || !doc.records(id).get("question")) {
          done.delete(cardKey(doc.id, id));
        }
      }
      for (const { from, fromDoc = doc.id, to } of transfers) {
        if (from) {
          moves.set(cardKey(doc.id, to), cardKey(fromDoc, from));
        }
      }
      // This device made the change, so nothing is still on its way.
      if (transfers.length || source === "undo" || source === "redo") {
        queueMicrotask(() => run(ids));
      }
      check();
    }),
    doc.onDidChangeWritable(() => {
      doc.blocks().forEach(({ id }) => lines.add(id));
      check();
    }),
    ctx.storage.workspace.onDidChange((keys) => {
      for (const key of keys) {
        const place = placeOf(key);
        if (place?.doc === doc.id) {
          lines.add(place.block);
          check();
        }
      }
    }),
  ];
  check(1000);
  return {
    dispose() {
      isOver = true;
      clearTimeout(timer);
      subscriptions.forEach((subscription) => subscription.dispose());
    },
  };
}

/**
 * Save both halves with `write`, and say so once this device has both. If the
 * browser is closed before that, `finish` completes the card at the next start.
 * Throws what `write` throws.
 */
export function savePair(
  ctx: Pick<PluginContext, "storage" | "ui">,
  ws: Workspace,
  doc: DocHandle,
  write: () => void,
  message: string,
) {
  const { device, workspace } = ctx.storage;
  const name = unfinished + doc.id;
  try {
    device.set(name, ws.id);
  } catch {
    // Storage is full. Then the card is completed when its note is opened.
  }
  try {
    write();
  } catch (error) {
    device.delete(name);
    throw error;
  }
  Promise.all(
    [doc, workspace].map((half) => half.whenSynced({ stage: "local" })),
  ).then(
    () => {
      device.delete(name);
      ctx.ui.notify(message);
    },
    (error) => {
      // The app keeps trying, also after the note was closed.
      if (error?.name !== "AbortError") {
        ctx.ui.notify(
          `The card is not on this device yet: ${errorText(error)}`,
        );
      }
    },
  );
}

/** Complete the cards that this device was saving when it was closed. */
export async function finish(
  ctx: Pick<PluginContext, "storage" | "docs">,
  ws: Workspace,
) {
  const { device } = ctx.storage;
  for (const [name, value] of Object.entries(device.entries())) {
    if (name.startsWith(unfinished) && value === ws.id) {
      try {
        const doc = await ctx.docs.get(ws, name.slice(unfinished.length));
        const lines = doc.blocks().map(({ id }) => id);
        addEntries(ctx, doc, lines);
      } finally {
        device.delete(name);
      }
    }
  }
}
