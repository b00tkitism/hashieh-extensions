import type { DocHandle, PluginContext, Workspace } from "@affine-ext/api";
import type { Question } from "./halves";
import { cardKey, identity, placesOf, type Card, type Deck } from "./schedules";

// A card lives in the line that its text went to last. Once the text is in
// another line, the one that it was cut out of has the card again only when that
// text is back. Until then, new text there is a new answer.

/** With its place, because a copy of the line takes its records along. */
export type Saved = Question &
  Pick<Card, "doc" | "block" | "first"> & { created: string };
/** Where a pasted question comes from. Only for cards without a whole copy. */
export type Origin = { question: string; first: string; created: string };
type Entries = Partial<Record<string, unknown>>;

export const whole = "card:";
export const origin = "origin";

export function versionsOf(records: Entries) {
  return Object.entries(records)
    .filter(([name]) => name.startsWith(whole))
    .map(([name, value]) => ({ name, card: value as Saved }))
    .filter(({ card }) => card?.question)
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** Which card a question is of. `isFirst` is false if `first` is a guess. */
type Source = Omit<Origin, "question"> & { isFirst: boolean };

/** What the questions in a line say about their cards. */
export function sourcesOf(records: Entries): (Source & Origin)[] {
  const from = records[origin] as Origin | undefined;
  return [
    ...versionsOf(records).map(({ card }) => ({
      question: card.question!,
      // Version 1.9.0 only saved the line where the question was written last.
      first: card.first ?? cardKey(card.doc, card.block),
      isFirst: card.first !== undefined,
      created: card.created,
    })),
    ...(from && from.question === records.question
      ? [{ ...from, isFirst: true }]
      : []),
  ];
}

export function isFrom(source: Source, key: string, card: Card) {
  const { first = key, created = "" } = card;
  // Without a date, only the line tells two cards apart.
  return source.created === created && (!!created || source.first === first);
}

export const mayBeFrom = ({ first, isFirst }: Source, at: string, card: Card) =>
  !card.created && !isFirst && first === at;

/** A line that says something and has a question. False for any other. */
export type Line = false | { left?: true; sources: Shown[] };
/** One line can have the questions of several people, and shows one of them. */
type Shown = Source & { isShown: boolean };

export function readLine(text = "", records: Entries = {}): Line {
  if (!text.trim() || !records.question) {
    return false;
  }
  const sources = sourcesOf(records).map(({ question, ...source }) => ({
    ...source,
    isShown: question === records.question,
  }));
  return records.left === undefined ? { sources } : { left: true, sources };
}

export const lineOf = (doc: DocHandle, block: string) =>
  readLine(doc.block(block)?.text, doc.records(block).entries());

export const isAsked = (doc: DocHandle, block: string) => !!lineOf(doc, block);

/**
 * Whether the card of this entry is in its line. Not if the user pasted another
 * one there. "left" if its text was cut out and the line says something else
 * now. Undefined if nobody can tell.
 */
export function stateFor(deck: Deck, key: string, line: Line | undefined) {
  if (!line) {
    return line;
  }
  const { left } = line;
  const card = deck[key];
  const shown = line.sources.filter(({ isShown }) => isShown);
  // Cards that people made from this line at the same time are all in it, and
  // the entry can be of another one until someone opens the note.
  const isMade = shown.some(({ first }) => first === key);
  const sources = isMade ? line.sources : shown;
  const isHere =
    // Older versions do not save which card a question is of.
    !sources.length ||
    sources.some((source) => isFrom(source, key, card)) ||
    [key, ...placesOf(deck, key)].some((at) =>
      sources.some((source) => mayBeFrom(source, at, card)),
    );
  return isHere && (left ? "left" : true);
}

/**
 * Whether a line that the text was cut out of is no longer the place of the
 * card. If the card did not go anywhere, the user wrote a new answer.
 */
export const hasGone = (deck: Deck, key: string) =>
  placesOf(deck, key).some(
    (at) => (deck[at].moved ?? "") >= (deck[key].moved ?? ""),
  );

/** Whether the card came to the line of `a` after that of `b`. */
function isLater(a: Card, b: Card) {
  const [one, other] = [a.moved ?? "", b.moved ?? ""];
  return one === other ? !a.copy && !!b.copy : one > other;
}

/**
 * Each card with the line where it lives, in these notes or only in `docId`,
 * and how many wait for their question. `lineAt` returns undefined for a line
 * that nobody can tell about.
 */
export function sortOut(
  deck: Deck,
  notes: ReadonlySet<string>,
  lineAt: (card: Card) => Line | undefined,
  docId?: string,
) {
  const shown = new Map<string, [string, Card]>();
  const waiting = new Set<string>();
  const there = new Set<string>();
  for (const [key, card] of Object.entries(deck)) {
    const id = identity(key, card);
    const isHere = docId === undefined || card.doc === docId;
    if (!notes.has(card.doc)) {
      continue;
    }
    const state = stateFor(deck, key, lineAt(card));
    if (state === false || (state === "left" && hasGone(deck, key))) {
      if (isHere) {
        waiting.add(id);
      }
      continue;
    }
    there.add(id);
    // Undo can bring the old line of a card back while it has a new one.
    const other = shown.get(id)?.[1];
    if (isHere && !(other && isLater(other, card))) {
      shown.set(id, [key, card]);
    }
  }
  there.forEach((id) => waiting.delete(id));
  return { cards: [...shown.values()], waiting: waiting.size };
}

/** What was in each line with a card, in that version. */
type Note = { version: string; lines: Record<string, Line> };

const prefix = "lines:";
const pause = 1000;

/**
 * Which cards can be asked, without opening their notes. Kept on this device,
 * so that a later start only reads the notes that changed.
 */
export function watchLines(
  ctx: PluginContext,
  ws: Workspace,
  signal: AbortSignal,
  refresh: () => void,
) {
  const { device } = ctx.storage;
  const isSupported = ctx.env.supports("doc-reads");
  const name = `${prefix}${ws.id}:`;
  const notes = new Map<string, Note>();
  /** Notes whose version has to be compared. */
  const changed = new Set<string>();
  let wanted = new Map<string, Set<string>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isReading = false;

  if (isSupported) {
    for (const [key, value] of Object.entries(device.entries())) {
      // Version 1.9.1 and older ones only saved whether there is a question.
      const isOld = (line: unknown) => line === true || line === "left";
      if (
        key.startsWith(name) &&
        !Object.values((value as Note).lines).some(isOld)
      ) {
        notes.set(key.slice(name.length), value as Note);
        changed.add(key.slice(name.length));
      }
    }
  }
  function save(id: string, note: Note) {
    notes.set(id, note);
    try {
      device.set(name + id, note);
    } catch {
      // Storage is full. The next start reads the note again.
    }
  }
  const isUnknown = (id: string, blocks: Set<string>) => {
    const lines = notes.get(id)?.lines;
    return !lines || [...blocks].some((block) => !(block in lines));
  };
  async function read() {
    const listed = new Set(ctx.docs.list(ws));
    const work = [...wanted].filter(
      ([id, blocks]) =>
        listed.has(id) && (changed.has(id) || isUnknown(id, blocks)),
    );
    if (!work.length) {
      return;
    }
    const versions = await ctx.docs.versions(ws, { signal });
    for (const [id, blocks] of work) {
      const version = versions[id] ?? "";
      changed.delete(id);
      const isSame = version && version === notes.get(id)?.version;
      if (isSame && !isUnknown(id, blocks)) {
        continue;
      }
      const found = await ctx.docs
        .readBlocks(ws, id, [...blocks], { records: true, signal })
        .catch(() => undefined);
      signal.throwIfAborted();
      if (!found) {
        // Not on this device. A change says when it is.
        missing.add(id);
        notes.delete(id);
        continue;
      }
      missing.delete(id);
      const lines: Note["lines"] = Object.fromEntries(
        [...blocks].map((key) => [key, false]),
      );
      for (const { id: block, text, records } of found) {
        lines[block] = readLine(text, records);
      }
      save(id, { version, lines });
      refresh();
    }
  }
  const missing = new Set<string>();
  function plan() {
    if (timer || isReading || signal.aborted) {
      return;
    }
    const isNews = [...wanted].some(
      ([id, blocks]) =>
        changed.has(id) || (!missing.has(id) && isUnknown(id, blocks)),
    );
    if (!isNews) {
      return;
    }
    timer = setTimeout(async () => {
      timer = undefined;
      isReading = true;
      try {
        await read();
      } catch (error) {
        if (!signal.aborted) {
          ctx.log.warn("Could not look for the questions of cards", error);
        }
        return;
      } finally {
        isReading = false;
      }
      plan();
    }, pause);
  }
  signal.addEventListener("abort", () => clearTimeout(timer));
  return {
    /** Undefined as long as nobody knows. */
    lineAt: ({ doc, block }: Card) => notes.get(doc)?.lines[block],
    changed(id: string) {
      changed.add(id);
      plan();
    },
    /** Look after the cards of these notes, but not after those of `open`. */
    follow(deck: Deck, open?: string) {
      if (!isSupported) {
        return;
      }
      wanted = new Map();
      for (const { doc, block } of Object.values(deck)) {
        if (doc !== open) {
          wanted.set(doc, (wanted.get(doc) ?? new Set()).add(block));
        }
      }
      plan();
    },
  };
}
