import type { Json, ObservableStorage } from "@affine-ext/api";
import type { CardInput } from "ts-fsrs";

export type Card = {
  doc: string;
  block: string;
  state: CardInput;
  /** Not in cards of versions before 1.8. */
  created?: string;
};
type Deck = Record<string, Card>;
type Review = { state: CardInput; at: string };
type Context = {
  storage: { workspace: ObservableStorage; user?: ObservableStorage };
};
const prefix = "schedule:";
const reviews = "review:";

// Everyone in the workspace has the same cards, but learns at their own pace.
// So the workspace says which cards there are, and each person's reviews are in
// their own storage. A card without one has the schedule that the workspace
// still holds from the time when all members shared it. That stays as it is,
// for members with an older version and for the start of everyone else.
/** Undefined on older hosts, where all members still share one schedule. */
const personal = ({ storage: { user } }: Context) =>
  user?.canWrite ? user : undefined;

export function scheduleChanged(keys: string[]) {
  return keys.some(
    (key) =>
      key === "deck" || key.startsWith(prefix) || key.startsWith(reviews),
  );
}

/** The cards of the workspace as this person has learned them. */
export function openDeck(ctx: Context): Deck {
  const deck = readDeck(ctx.storage.workspace);
  for (const [name, value] of Object.entries(personal(ctx)?.entries() ?? {})) {
    const card = name.startsWith(reviews) && deck[name.slice(reviews.length)];
    const review = value as unknown as Review | null;
    // A card that was removed and made again starts from the beginning.
    if (card && review?.state && !(review.at < (card.created ?? ""))) {
      card.state = review.state;
    }
  }
  return deck;
}

export function createCard(
  ctx: Context,
  key: string,
  card: Pick<Card, "doc" | "block" | "state">,
) {
  const created = new Date().toISOString();
  writeSchedule(ctx.storage.workspace, key, { ...card, created });
}

export function saveReview(
  ctx: Context,
  key: string,
  card: Card,
  state: CardInput,
) {
  const own = personal(ctx);
  if (own) {
    const review: Review = { state, at: new Date().toISOString() };
    own.set(reviews + key, JSON.parse(JSON.stringify(review)) as Json);
  } else {
    writeSchedule(ctx.storage.workspace, key, { ...card, state });
  }
}

export function removeCard(ctx: Context, key: string) {
  writeSchedule(ctx.storage.workspace, key, null);
  personal(ctx)?.delete(reviews + key);
}

// Each Y.Map entry merges independently. Read untouched cards from older
// decks without copying them over a review that may still be syncing.
export function readDeck(storage: ObservableStorage): Deck {
  const entries = storage.entries();
  const cards: Deck = Object.create(null);
  for (const [key, card] of Object.entries(
    (entries.deck ?? {}) as unknown as Deck,
  )) {
    if (card?.state && key === `${card.doc}:${card.block}`) {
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
    } else if (card?.state && key === `${card.doc}:${card.block}`) {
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
  // FSRS uses Date instances; normalize them to the historical JSON format.
  storage.set(prefix + key, JSON.parse(JSON.stringify(card)) as Json);
}
