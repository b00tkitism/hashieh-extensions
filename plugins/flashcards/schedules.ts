import type { DocHandle, Json, ObservableStorage } from "@affine-ext/api";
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

/** The same for each line that a card has been in. */
export const identity = (key: string, { first = key, created = "" }: Card) =>
  `${first}|${created}`;

function keep(storage: ObservableStorage, key: string, card?: Card) {
  if (card) {
    writeEntry(storage, `${kept}${key}:${card.created ?? ""}`, card);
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
  const isOlder = ({ created = "" }: Card) => !(review.at < created);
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
  key: string,
  card: Card | null,
  note: () => void,
) {
  const storage = ctx.storage.workspace;
  const before = storage.entries();
  replaceCard(storage, key, card);
  try {
    note();
  } catch (error) {
    const name = prefix + key;
    if (name in before) {
      storage.set(name, before[name]);
    }
    Object.keys(storage.entries())
      .filter((name) => !(name in before))
      .forEach((name) => storage.delete(name));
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
  together(ctx, key, { ...card, created, whole: true }, () => note(created));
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

/** Undo in the note brings the card back, with everything that was learned. */
export function removeCard(
  ctx: Context,
  key: string,
  note: () => void = () => {},
) {
  together(ctx, key, null, note);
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
