import type { DocHandle, Json, ObservableStorage } from "@hashieh-ext/api";
import type { CardInput } from "ts-fsrs";

export type Card = {
  doc: string;
  block: string;
  state: CardInput;
  /** Not in cards of versions before 1.8. */
  created?: string;
  /** Made with 1.9 or later, so its question names its card. See halves.ts. */
  whole?: true;
  /** Where the card was first, if its text has moved to this line. */
  first?: string;
  moved?: string;
  /** In a copy of its line, because the line itself is gone. */
  copy?: true;
};
export type Deck = Record<string, Card>;
/** `card` is not in reviews of versions before 1.9. */
type Review = { state: CardInput; at: string; card?: string };
type Context = {
  storage: { workspace: ObservableStorage; user?: ObservableStorage };
};
const prefix = "schedule:";
const reviews = "review:";
// Nothing that was learned is ever deleted. An entry that has to make room, for
// another card or because the user removed the card, is kept under this name.
const kept = "kept:";

// Everyone in the workspace has the same cards, but learns at their own pace.
// So the workspace says which cards there are, and each person's reviews are in
// their own storage. A card without one has the schedule that the workspace
// still holds from the time when all members shared it. That stays as it is,
// for members with an older version and for the start of everyone else.
/** Undefined on older hosts, where all members still share one schedule. */
const personal = ({ storage: { user } }: Context) =>
  user?.canWrite ? user : undefined;

export const cardKey = (doc: string, block: string) => `${doc}:${block}`;

/** When the card came to this line. 0 if it was made there, or for no date. */
export const movedAt = ({ moved = "" }: Card) => Date.parse(moved) || 0;

/** The same for each line that a card has been in. */
export const identity = (key: string, { first = key, created = "" }: Card) =>
  `${first}|${created}`;

/** The other lines that the card of this line has been in. */
export function placesOf(deck: Deck, key: string) {
  const id = deck[key] && identity(key, deck[key]);
  return Object.keys(deck).filter(
    (at) => at !== key && identity(at, deck[at]) === id,
  );
}

function keep(storage: ObservableStorage, key: string, card?: Card) {
  if (card) {
    // Cards of versions before 1.8 have no date to tell them apart.
    const from = card.first === undefined ? "" : `@${card.first}`;
    writeEntry(storage, `${kept}${key}:${card.created ?? ""}${from}`, card);
  }
}

/** All cards that had to make room, with the line where each was. */
export function keptEntries(storage: ObservableStorage) {
  return Object.entries(storage.entries())
    .filter(([name]) => name.startsWith(kept))
    .map(([, value]) => value as unknown as Card)
    .filter((card) => card?.state)
    .map((card): [string, Card] => [cardKey(card.doc, card.block), card]);
}

/** Cards that were in this line, the latest one first. */
export function keptCards(storage: ObservableStorage, key: string) {
  return keptEntries(storage)
    .filter(([at]) => at === key)
    .map(([, card]) => card)
    .sort((a, b) => ((a.created ?? "") > (b.created ?? "") ? -1 : 1));
}

/** Whether the user removed the card that was in this line. */
export const isRemoved = (storage: ObservableStorage, key: string) =>
  storage.get(prefix + key) === null;

/** Which card an entry in the workspace is about, also if it was removed. */
export function placeOf(name: string) {
  const end = name.lastIndexOf(":");
  return name.startsWith(prefix) && end >= prefix.length
    ? { doc: name.slice(prefix.length, end), block: name.slice(end + 1) }
    : undefined;
}

export function scheduleChanged(keys: string[]) {
  return keys.some(
    (key) =>
      key === "deck" || key.startsWith(prefix) || key.startsWith(reviews),
  );
}

/** Which card a review is about. Reviews of older versions do not say it. */
function reviewed(ctx: Context, deck: Deck, key: string, review: Review) {
  if (review.card !== undefined) {
    return review.card;
  }
  // The card was here at that time, before others came to this line.
  const isOlder = (card: Card) =>
    !(review.at < (card.created ?? "")) &&
    ((card.first ?? key) === key || !(Date.parse(review.at) < movedAt(card)));
  const card =
    deck[key] && isOlder(deck[key])
      ? deck[key]
      : keptCards(ctx.storage.workspace, key).find(isOlder);
  return card && identity(key, card);
}

/** The cards of the workspace as this person has learned them. */
export function openDeck(ctx: Context): Deck {
  const deck = readDeck(ctx.storage.workspace);
  const latest = new Map<string, Review>();
  for (const [name, value] of Object.entries(personal(ctx)?.entries() ?? {})) {
    const review = value as unknown as Review | null;
    if (!name.startsWith(reviews) || !review?.state) {
      continue;
    }
    const card = reviewed(ctx, deck, name.slice(reviews.length), review);
    if (card !== undefined && !(review.at <= latest.get(card)?.at!)) {
      latest.set(card, review);
    }
  }
  for (const [key, card] of Object.entries(deck)) {
    card.state = latest.get(identity(key, card))?.state ?? card.state;
  }
  return deck;
}

/** What to tell someone who may not change the cards of this note. */
export function readOnly(ctx: Context, doc: Pick<DocHandle, "canWrite">) {
  if (!doc.canWrite) {
    return "You can only read this note, so you cannot change its flashcards.";
  }
  // Undefined on older hosts.
  if (ctx.storage.workspace.canWrite === false) {
    return "You can only read this workspace right now, so you cannot change its flashcards.";
  }
}

// The question is in the note and the card in the workspace, which can have
// different rights. Change the card first and take that back if the note
// cannot follow, so that neither is there without the other. What only shows
// later is for halves.ts.
function together(
  ctx: Context,
  cards: [key: string, card: Card | null][],
  note: () => void,
) {
  const storage = ctx.storage.workspace;
  const before = storage.entries();
  cards.forEach(([key, card]) => replaceCard(storage, key, card));
  try {
    note();
  } catch (error) {
    for (const [name, value] of Object.entries(storage.entries())) {
      if (!(name in before)) {
        storage.delete(name);
      } else if (JSON.stringify(value) !== JSON.stringify(before[name])) {
        storage.set(name, before[name]);
      }
    }
    throw error;
  }
}

export function createCard(
  ctx: Context,
  key: string,
  card: Pick<Card, "doc" | "block" | "state">,
  note: (created: string) => void = () => {},
) {
  const created = new Date().toISOString();
  together(ctx, [[key, { ...card, created, whole: true }]], () =>
    note(created),
  );
}

export function saveReview(
  ctx: Context,
  key: string,
  card: Card,
  state: CardInput,
) {
  const own = personal(ctx);
  const { workspace } = ctx.storage;
  const deck = readDeck(workspace);
  const id = identity(key, card);
  if (!own) {
    for (const [other, entry] of Object.entries({ ...deck, [key]: card })) {
      if (identity(other, entry) === id) {
        writeSchedule(workspace, other, { ...entry, state });
      }
    }
    return;
  }
  const name = reviews + key;
  const before = own.get(name) as unknown as Review | undefined;
  const other = before?.state && reviewed(ctx, deck, key, before);
  if (other && other !== id) {
    writeEntry(own, reviews + other, { ...before, card: other });
  }
  const review: Review = { state, at: new Date().toISOString(), card: id };
  writeEntry(own, name, review);
}

/**
 * Remove a card from each line that it has been in, or an earlier one would
 * have it again. Undo in the note brings it back, with everything that was
 * learned.
 */
export function removeCard(
  ctx: Context,
  key: string,
  note: () => void = () => {},
) {
  const places = placesOf(readDeck(ctx.storage.workspace), key);
  together(
    ctx,
    [key, ...places].map((at) => [at, null]),
    note,
  );
}

/** What is there now is kept if it is another card. */
export function replaceCard(
  storage: ObservableStorage,
  key: string,
  card: Card | null,
) {
  const before = readDeck(storage)[key];
  if (before && (!card || identity(key, before) !== identity(key, card))) {
    keep(storage, key, before);
  }
  writeSchedule(storage, key, card);
}

// Each Y.Map entry merges independently. Read untouched cards from older
// decks without copying them over a review that may still be syncing.
export function readDeck(storage: ObservableStorage): Deck {
  const entries = storage.entries();
  const cards: Deck = Object.create(null);
  for (const [key, card] of Object.entries(
    (entries.deck ?? {}) as unknown as Deck,
  )) {
    if (card?.state && key === cardKey(card.doc, card.block)) {
      cards[key] = card;
    }
  }
  for (const [name, value] of Object.entries(entries)) {
    if (!name.startsWith(prefix)) {
      continue;
    }
    const key = name.slice(prefix.length);
    const card = value as Card | null;
    if (card === null) {
      delete cards[key];
    } else if (card?.state && key === cardKey(card.doc, card.block)) {
      cards[key] = card;
    }
  }
  return cards;
}

export function writeSchedule(
  storage: ObservableStorage,
  key: string,
  card: Card | null,
) {
  // Null hides a removed legacy schedule even if an old deck arrives later.
  writeEntry(storage, prefix + key, card);
}

function writeEntry(storage: ObservableStorage, name: string, value: unknown) {
  // FSRS uses Date instances; normalize them to the historical JSON format.
  storage.set(name, JSON.parse(JSON.stringify(value)) as Json);
}
