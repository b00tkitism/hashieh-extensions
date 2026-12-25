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
import {
  cardKey,
  placeOf,
  readDeck,
  readOnly,
  writeSchedule,
  type Card,
} from "./schedules";

// A card is in two documents: its question beside the line in the note, and its
// place and schedule in the workspace, which finds it without opening notes.
// One can stay without the other, because the server refused it or because the
// browser was closed in between. The rule for that: the note decides. A
// question without its entry in the workspace gets it again, and an entry
// without a question goes. So nothing that a person typed is lost, and whoever
// opens the note and may change both puts it right.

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

/**
 * Give questions of these lines their entry in the workspace. `done` has those
 * that got one before, so that two devices cannot go on without end.
 */
export function addEntries(
  ctx: Context,
  doc: DocHandle,
  blocks: Iterable<string>,
  done = new Map<string, string>(),
) {
  if (readOnly(ctx, doc)) {
    return;
  }
  const deck = readDeck(ctx.storage.workspace);
  for (const block of blocks) {
    const key = cardKey(doc.id, block);
    if (deck[key] || !doc.block(block)) {
      continue;
    }
    const records = doc.records(block);
    if (!records.get("question")) {
      continue;
    }
    const created = versions(records).find(
      ({ card }) => card.doc === doc.id && card.block === block,
    )?.card.created;
    if (created !== undefined && done.get(key) !== created) {
      done.set(key, created);
      const state = createEmptyCard(new Date(created));
      const entry = { doc: doc.id, block, state, created };
      writeSchedule(ctx.storage.workspace, key, entry);
    }
  }
}

/** Remove entries whose line is there and has no question. */
export function dropEntries(
  ctx: Context,
  doc: DocHandle,
  done = new Map<string, string>(),
) {
  if (readOnly(ctx, doc)) {
    return;
  }
  const storage = ctx.storage.workspace;
  for (const [key, card] of Object.entries(readDeck(storage))) {
    if (
      card.doc === doc.id &&
      doc.block(card.block) &&
      !doc.records(card.block).get("question")
    ) {
      done.delete(key);
      writeSchedule(storage, key, null);
    }
  }
}

/** Apply the rule to a note while it is on screen. */
export function keepWhole(
  ctx: Pick<PluginContext, "storage" | "log">,
  doc: DocHandle,
): Disposable {
  const done = new Map<string, string>();
  const lines = new Set(doc.blocks().map(({ id }) => id));
  let synced = false;
  let timer: ReturnType<typeof setTimeout>;
  const run = () => {
    try {
      addEntries(ctx, doc, lines, done);
      lines.clear();
      // Before that, the question can still be on its way.
      if (synced) {
        dropEntries(ctx, doc, done);
      }
    } catch (error) {
      ctx.log.error(error);
    }
  };
  const check = (delay = patience) => {
    clearTimeout(timer);
    timer = setTimeout(run, delay);
  };
  const subscriptions = [
    doc.onDidChange(({ added, changed }) => {
      [...added, ...changed].forEach((id) => lines.add(id));
      check();
    }),
    doc.onDidChangeWritable(() => {
      doc.blocks().forEach(({ id }) => lines.add(id));
      check();
    }),
    doc.watchSync((state) => {
      const isSynced = state.synced && !state.removed;
      if (isSynced && !synced) {
        check();
      }
      synced = isSynced;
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
