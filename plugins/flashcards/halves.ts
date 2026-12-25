import type {
  Change,
  Disposable,
  DocHandle,
  Json,
  PluginContext,
  Transfer,
  Workspace,
} from "@affine-ext/api";
import { createEmptyCard } from "ts-fsrs";
import { errorText } from "../../shared/ui";
import type { Cloze } from "./content";
import { hasGone, isAsked, lineState } from "./lines";
import {
  cardKey,
  identity,
  isRemoved,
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
type Saved = Question &
  Pick<Card, "doc" | "block" | "first"> & { created: string };
/** Where a pasted question comes from. Only for cards without a whole copy. */
type Origin = { question: string; first: string; created: string };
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
const origin = "origin";
// The text that was cut out of the line, see lines.ts. Neither this nor the
// origin is an Undo step, or the user would have to undo something unseen.
const left = "left";
const quiet = { undo: "none" } as const;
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
  card: Pick<Card, "created" | "first">,
) {
  const { created = "" } = card;
  // Without a date, a later line could not tell which card it is.
  const { first = created ? undefined : cardKey(doc.id, block) } = card;
  const records = doc.records(block);
  const name =
    current(records)?.name ??
    `${whole}${created}-${Math.random().toString(36).slice(2)}`;
  showQuestion(records, question);
  const saved: Saved = { ...question, doc: doc.id, block, created, first };
  records.set(name, JSON.parse(JSON.stringify(saved)) as Json);
}

/** Call it inside `transact`. */
export function clearQuestion(records: Records) {
  showQuestion(records, {});
  [origin, left, ...versions(records).map(({ name }) => name)]
    .filter((name) => records.get(name) !== undefined)
    .forEach((name) => records.delete(name));
}

/** Forget what others asked about this line. Call it inside `transact`. */
export function keepShown(records: Records) {
  otherQuestions(records).forEach(({ name }) => records.delete(name));
}

/** What the shown question says about its card. */
function sources(records: Records) {
  const question = records.get("question");
  const from = records.get(origin) as Origin | undefined;
  const own = versions(records).filter(
    ({ card }) => card.question === question,
  );
  return [
    ...own.map(({ card: { doc, block, first, created } }) => ({
      // Version 1.9.0 only saved the line where the question was written last.
      first: first ?? cardKey(doc, block),
      isFirst: first !== undefined,
      created,
    })),
    ...(from && from.question === question ? [{ ...from, isFirst: true }] : []),
  ];
}

/** Whether the question in this line is surely the one of this entry. */
function isOf(records: Records, key: string, card: Card) {
  const { first = key, created = "" } = card;
  const known = sources(records);
  if (!known.length) {
    // Older versions do not save which card a question is of.
    return !card.whole && first === key;
  }
  // Without a date, only the line tells two cards apart.
  return known.some(
    (source) =>
      source.created === created && (created || source.first === first),
  );
}

/** Whether nothing says that the question is of another card. */
function mayBeOf(records: Records, key: string, card: Card) {
  const { created = "" } = card;
  const known = sources(records);
  return known.length
    ? !created && known.some(({ first, isFirst }) => !isFirst && first === key)
    : !card.whole ||
        versions(records).some(({ card }) => card.created === created);
}

/**
 * Give questions of these lines their entry in the workspace. `done` has those
 * that got one before, so that two devices cannot go on without end. Returns
 * lines whose card is the one of another line.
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
    const now = deck[key];
    if (!now && records.get(left) !== undefined) {
      // The card was removed after its text had left this line.
      continue;
    }
    if (now && isOf(records, key, now)) {
      continue;
    }
    const before = keptCards(storage, key);
    const sure = before.find((card) => isOf(records, key, card));
    if (!sure && now && mayBeOf(records, key, now)) {
      continue;
    }
    const card =
      sure ??
      before.find((card) => mayBeOf(records, key, card)) ??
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
    const { created, first } = made.card;
    // A card of a version before 1.8 has no date.
    const state = createEmptyCard(created ? new Date(created) : new Date());
    const card: Card = { doc, block, state, whole: true };
    return {
      ...card,
      ...(created ? { created } : {}),
      ...(first === undefined ? {} : { first }),
    };
  }
}

/** Lines that were made from others on this device, with their original. */
type Moves = Map<string, string>;

/** A line that the card of this question is or was in. */
function placeOfCard(records: Records, deck: Deck, key: string, moves: Moves) {
  const places = [
    key,
    ...sources(records).map(({ first }) => first),
    ...versions(records).map(({ card }) => cardKey(card.doc, card.block)),
  ];
  const passed = new Set([key]);
  for (let at = moves.get(key); at && !passed.has(at); at = moves.get(at)) {
    passed.add(at);
    places.push(at);
  }
  const known = places.filter((at) => deck[at]);
  return (
    known.find((at) => isOf(records, at, deck[at])) ??
    known.find((at) => mayBeOf(records, at, deck[at]))
  );
}

/**
 * The app gives a line another ID when it becomes a list or a heading, and when
 * it is cut and pasted. Its card goes along, unless a line that has it is still
 * there, because then this one is a copy. A copy has the card once the others
 * are gone. The entries of the other lines stay, for Undo.
 *
 * `isMoved` is true if the user brought the text to this line just now, with
 * Undo and Redo too.
 */
async function settle(
  ctx: Pick<PluginContext, "storage" | "docs" | "env">,
  ws: Workspace,
  doc: DocHandle,
  block: string,
  moves: Moves,
  isMoved: boolean,
) {
  const storage = ctx.storage.workspace;
  const key = cardKey(doc.id, block);
  const find = () => {
    const deck = readDeck(storage);
    const from =
      isAsked(doc, block) && !readOnly(ctx, doc)
        ? placeOfCard(doc.records(block), deck, key, moves)
        : undefined;
    if (from === undefined) {
      return;
    }
    const id = identity(from, deck[from]);
    const own = deck[key];
    const has = own && identity(key, own) === id;
    if (has && !(isMoved && (own.copy || hasGone(deck, key)))) {
      return;
    }
    const isSame = ([at, card]: [string, Card]) => identity(at, card) === id;
    const lines = Object.entries(deck).filter(isSame);
    const last = [...lines, ...keptEntries(storage).filter(isSame)]
      .sort(([, a], [, b]) => ((a.moved ?? "") > (b.moved ?? "") ? -1 : 1))
      .at(0)!;
    return { id, deck, others: lines.filter(([at]) => at !== key), last };
  };
  const found = find();
  if (!found?.others.length) {
    return;
  }
  const text = doc.block(block)!.text.trim();
  for (const [at, card] of found.others) {
    // The user pasted the original, so a copy that stood in gives way.
    if (isMoved && card.copy) {
      continue;
    }
    if (await isThere(ctx, ws, doc, found.deck, at, text)) {
      return;
    }
  }
  const now = find();
  // The user may have removed it where it was last, or gone on meanwhile.
  if (!now || now.id !== found.id || isRemoved(storage, now.last[0])) {
    return;
  }
  const { copy, ...card } = now.last[1];
  replaceCard(storage, key, {
    ...card,
    doc: doc.id,
    block,
    first: now.id.slice(0, now.id.lastIndexOf("|")),
    ...(isMoved ? { moved: new Date().toISOString() } : { copy: true }),
  });
}

/**
 * Whether a line still has its card, although `text` came from it. Also true if
 * this device cannot tell.
 */
async function isThere(
  ctx: Pick<PluginContext, "docs" | "env">,
  ws: Workspace,
  open: DocHandle,
  deck: Deck,
  key: string,
  text: string,
) {
  const { doc, block } = deck[key];
  const decide = (line = "", records: Record<string, unknown> = {}) => {
    const state = lineState(line, records);
    return state === "left"
      ? records[left] !== text && !hasGone(deck, key)
      : state;
  };
  if (doc === open.id) {
    return decide(open.block(block)?.text, open.records(block).entries());
  }
  if (!ctx.env.supports("doc-reads") || !ctx.docs.list(ws).includes(doc)) {
    return true;
  }
  try {
    const options = { records: true };
    const found = await ctx.docs.readBlocks(ws, doc, [block], options);
    return !found || found.some((line) => decide(line.text, line.records));
  } catch {
    return true;
  }
}

/** Bring the cards of these lines in order. Returns those that are copies. */
export async function completeCards(
  ctx: Pick<PluginContext, "storage" | "docs" | "env">,
  ws: Workspace,
  doc: DocHandle,
  blocks: Iterable<string>,
  moves: Moves = new Map(),
  done?: Map<string, string>,
  moved: ReadonlySet<string> = new Set(),
) {
  const strays = addEntries(ctx, doc, blocks, done);
  for (const block of new Set([...strays, ...moved])) {
    await settle(ctx, ws, doc, block, moves, moved.has(block));
  }
  return strays;
}

/** Note in the line which text the user cut out of it, until that is back. */
function noteCuts(
  ctx: Pick<PluginContext, "storage">,
  doc: DocHandle,
  { source, changed }: Change,
  emptied: Map<string, string>,
) {
  const cuts = new Map<string, string | undefined>();
  if (source === "user" || source === "redo") {
    const deck = readDeck(ctx.storage.workspace);
    for (const [block, text] of emptied) {
      const key = cardKey(doc.id, block);
      const records = doc.records(block);
      const isOther = records.get(left) !== undefined && deck[key];
      if (records.get("question") && !(isOther && hasGone(deck, key))) {
        cuts.set(block, text);
      }
    }
  } else if (source === "undo") {
    for (const block of changed) {
      const cut = doc.records(block).get(left);
      if (typeof cut === "string" && doc.block(block)?.text.includes(cut)) {
        cuts.set(block, undefined);
      }
    }
  }
  return cuts;
}

/** Which card came with a pasted question, if the question does not say so. */
function noteOrigins(
  ctx: Pick<PluginContext, "storage">,
  doc: DocHandle,
  transfers: Transfer[],
) {
  const origins = new Map<string, Origin | undefined>();
  const deck = readDeck(ctx.storage.workspace);
  for (const { from, fromDoc = doc.id, to, reason } of transfers) {
    const records = doc.block(to) && doc.records(to);
    const question = records?.get("question");
    if (from === undefined || !records || typeof question !== "string") {
      continue;
    }
    // Lines that were joined keep the question of the first one.
    if (reason === "convert") {
      continue;
    }
    const key = cardKey(fromDoc, from);
    const card = deck[key];
    const isNew = key !== cardKey(doc.id, to) && !sources(records).length;
    const { first = key, created = "" } = card ?? {};
    origins.set(
      to,
      card && !card.whole && isNew ? { question, first, created } : undefined,
    );
  }
  return origins;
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
  const copies = new Set<string>();
  /** What the lines with a question say. */
  const texts = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout>;
  let isOver = false;
  const run = async (ids: string[], moved?: Set<string>) => {
    if (isOver) {
      return;
    }
    try {
      const all = [ctx, ws, doc, ids, moves, done, moved] as const;
      const strays = await completeCards(...all);
      strays.forEach((id) => copies.add(id));
    } catch (error) {
      if (!isOver) {
        ctx.log.error(error);
      }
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
  const read = (id: string) => {
    const before = texts.get(id);
    const now = isAsked(doc, id) ? doc.block(id)!.text.trim() : undefined;
    if (now === undefined) {
      texts.delete(id);
    } else {
      texts.set(id, now);
    }
    return { before, now };
  };
  lines.forEach(read);
  const note = (change: Change, emptied: Map<string, string>) => {
    if (readOnly(ctx, doc)) {
      return;
    }
    const { source, transfers = [] } = change;
    const cuts = noteCuts(ctx, doc, change, emptied);
    const origins =
      source === "user" ? noteOrigins(ctx, doc, transfers) : new Map();
    // A copy starts afresh, whatever happened to the text of the original.
    for (const block of origins.keys()) {
      if (doc.records(block).get(left) !== undefined) {
        cuts.set(block, undefined);
      }
    }
    if (!cuts.size && ![...origins.values()].some(Boolean)) {
      return;
    }
    doc.transact(() => {
      for (const [block, text] of cuts) {
        const records = doc.records(block);
        if (text === undefined) {
          records.delete(left);
        } else {
          records.set(left, text);
        }
      }
      for (const [block, from] of origins) {
        if (from) {
          doc.records(block).set(origin, from);
        }
      }
    }, quiet);
  };
  const subscriptions = [
    doc.onDidChange((change) => {
      const { added, changed, removed, source, transfers = [] } = change;
      const ids = [...added, ...changed];
      const isBack = source === "undo" || source === "redo";
      const emptied = new Map<string, string>();
      /** Lines that the text of a card has just come to. */
      const moved = new Set<string>();
      for (const id of [...ids, ...removed]) {
        const { before, now } = read(id);
        if (before !== undefined && now === undefined) {
          emptied.set(id, before);
        } else if (before === undefined && now !== undefined && isBack) {
          moved.add(id);
        }
      }
      try {
        note(change, emptied);
      } catch (error) {
        ctx.log.error(error);
      }
      if (emptied.size) {
        copies.forEach((id) => lines.add(id));
        copies.clear();
      }
      for (const id of ids) {
        lines.add(id);
        if (!doc.block(id) || !doc.records(id).get("question")) {
          done.delete(cardKey(doc.id, id));
        }
      }
      for (const { from, fromDoc = doc.id, to } of transfers) {
        if (from) {
          moves.set(cardKey(doc.id, to), cardKey(fromDoc, from));
          moved.add(to);
        }
      }
      // This device made the change, so nothing is still on its way.
      if (transfers.length || isBack) {
        queueMicrotask(() => run(ids, moved));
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
