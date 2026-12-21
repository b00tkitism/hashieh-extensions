import type { Json, ObservableStorage } from "@affine-ext/api";
import type { CardInput } from "ts-fsrs";

export type Card = { doc: string; block: string; state: CardInput };
type Deck = Record<string, Card>;
const prefix = "schedule:";

export function scheduleChanged(keys: string[]) {
  return keys.some((key) => key === "deck" || key.startsWith(prefix));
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
