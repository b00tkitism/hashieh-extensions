import { fsrs, createEmptyCard, Rating } from "ts-fsrs";
import type {
  Disposable,
  DocHandle,
  Json,
  PluginContext,
  Workspace,
} from "@affine-ext/api";
import { active } from "../../shared/ui";
import {
  action,
  actionsCSS,
  hints,
  navigateResults,
  result,
} from "../../shared/actions";
import { locate, source, target } from "../../shared/blocks";
import { content, mask } from "./content";
import { registerAIDrafts } from "./ai";
import {
  clearQuestion,
  completeCards,
  finish,
  keepShown,
  keepWhole,
  otherQuestions,
  readQuestion,
  savePair,
  showQuestion,
  writeQuestion,
} from "./halves";
import { isAsked, lineOf, sortOut, watchLines } from "./lines";
import {
  createCard,
  openDeck,
  readOnly,
  removeCard,
  saveReview,
  scheduleChanged,
  type Card,
  type Deck,
} from "./schedules";

const due = (card: Card) => +new Date(card.state.due);
function interval(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) {
    return `${minutes} min`;
  }
  if (minutes < 1440) {
    return `${Math.round(minutes / 60)} hr`;
  }
  const days = Math.round(minutes / 1440);
  return `${days} day${days === 1 ? "" : "s"}`;
}
const element = (tag: string, value: string, style = "") => {
  const el = document.createElement(tag);
  el.className = style;
  el.textContent = value;
  return el;
};
export function activate(ctx: PluginContext) {
  ctx.ui.injectStyle(
    actionsCSS +
      `
    .hsh-study { display:grid; grid-template-columns:minmax(0,1fr); gap:14px }
    .hsh-study h4 { font-size:19px; line-height:1.45; font-weight:550; margin:4px 0; white-space:pre-wrap }
    .hsh-study p { white-space:pre-wrap; font-size:15px; line-height:1.6; margin:0 }
    .hsh-study .hsh-answer { padding:12px 14px; border-radius:9px; background:var(--affine-v2-layer-background-secondary,#8881); user-select:text }
    .hsh-study .hsh-controls { gap:6px; justify-content:space-between }
    .hsh-study .hsh-grades button.hsh-action { flex:1; padding:8px 4px; display:grid; gap:2px; border:1px solid var(--affine-ext-line); text-align:center; font-weight:500 }
    .hsh-study .hsh-grades small { opacity:.8; font-size:12px }
    .hsh-study .hsh-progress { height:3px; border-radius:3px; background:var(--affine-ext-hover); overflow:hidden }
    .hsh-progress div { background:var(--affine-ext-accent); height:100% }
    .hsh-study .hsh-tab { border:none; font-size:13px; color:var(--affine-ext-muted); padding-inline:7px }
    .hsh-study .hsh-segment { display:inline-flex; background:var(--affine-v2-layer-background-secondary,#8881); border-radius:8px; padding:3px; gap:2px }
    .hsh-study .hsh-segment .hsh-tab { background:none; min-height:26px; padding:3px 9px }
    .hsh-study .hsh-segment .hsh-tab[aria-pressed=true] { color:inherit; background:var(--affine-ext-surface); box-shadow:0 1px 3px #0002 }
    .hsh-study .hsh-hints { margin-top:0; border:0; padding:0; justify-content:center }
    .hsh-study .hsh-review { min-height:110px; display:grid; align-content:center; padding:12px 0; user-select:text }
    .hsh-study .hsh-review h4 { font-size:21px; line-height:1.5 }
    .hsh-study button[data-reveal] { padding-block:8px }
    .hsh-study .hsh-count { margin-inline-end:auto }
    .hsh-study .hsh-source { border-inline-start:2px solid var(--affine-ext-line); padding-inline-start:12px; max-height:24vh; overflow:auto }
    .hsh-study .hsh-choice { display:flex; align-items:center; gap:12px; border:1px solid var(--affine-ext-line); border-radius:9px; padding-block:8px; padding-inline:12px 8px }
    .hsh-study .hsh-choice p { flex:1; min-width:0; overflow-wrap:anywhere }
    .hsh-study .hsh-choice button { flex:none }
    .hsh-due:not(:empty) { margin-inline-start:auto; font-size:12px; color:var(--affine-v2-text-secondary,#777); font-variant-numeric:tabular-nums; background:var(--affine-v2-layer-background-hoverOverlay,#8881); border-radius:5px; padding:0 6px }
    @media (pointer:coarse), (max-width:600px) {
      .hsh-study .hsh-segment .hsh-tab { min-height:36px; padding-inline:6px }
      .hsh-study .hsh-grades { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) }
    }
  `,
  );
  const scheduler = fsrs();
  const deck = (): Deck => (ctx.workspaces.current ? openDeck(ctx) : {});
  const badges = new Set<HTMLElement>();
  const markers = ctx.ui.registerBlockMarkers("flashcards.edit");
  // The host asks for both toolbar labels as the selection moves. Reuse
  // the badge index here; all edit and review actions reread the deck.
  let cardKeys = new Set<string>();
  ctx.commands.present("flashcards.add", (at, surface) => {
    if (cardKeys.has(`${at.doc}:${at.id}`)) {
      return false;
    }
    if (at.selected.trim()) {
      return surface === "mobile"
        ? "Hide answer"
        : "Hide selection on flashcard";
    }
  });
  ctx.commands.present("flashcards.edit", (at) =>
    cardKeys.has(`${at.doc}:${at.id}`) ? "Edit flashcard" : false,
  );
  ctx.commands.present("flashcards.ai", (at) =>
    cardKeys.has(`${at.doc}:${at.id}`) ? false : "Draft flashcard with AI",
  );
  // Notes that this account may no longer read. docs.list still has them.
  const refused = new Set<string>();
  let lines: ReturnType<typeof watchLines> | undefined;
  type Screen = { id: string; doc?: DocHandle; dispose(): void };
  let onScreen: Screen | undefined;
  /** Undefined if unknown. */
  function lineAt(card: Card) {
    const doc = onScreen?.id === card.doc ? onScreen.doc : undefined;
    return doc && doc.ready !== false
      ? lineOf(doc, card.block)
      : lines?.lineAt(card);
  }
  // Keep the entire saved deck for Restore. Only project visible notes into
  // the sidebar and review UI, and of them the cards that have a question.
  function sorted(cards: Deck, docId?: string) {
    const ws = ctx.workspaces.current;
    const visible = new Set(ws && ctx.docs.list(ws));
    refused.forEach((id) => visible.delete(id));
    return sortOut(cards, visible, lineAt, docId);
  }
  const visibleCards = (cards: Deck, docId?: string) =>
    sorted(cards, docId).cards;
  function onInvalidate(ws: Workspace, fn: (id: string) => void) {
    return ctx.docs.onDidChange(ws, (change) => {
      const { docId, added, changed, removed } = change;
      if (!added.length && !changed.length && !removed.length) {
        if (change.kind === "access") {
          const isListed = ctx.docs.list(ws).includes(docId);
          if (isListed && ctx.docs.title(ws, docId) === undefined) {
            refused.add(docId);
          } else {
            refused.delete(docId);
          }
        }
        fn(docId);
      }
    });
  }
  let cardDocs = new Set<string>();
  let lastDeck: Deck = {};
  const update = () => {
    const saved = (lastDeck = deck());
    lines?.follow(saved, onScreen?.doc?.id);
    const cards = visibleCards(saved);
    cardKeys = new Set(cards.map(([key]) => key));
    cardDocs = new Set(Object.values(saved).map((card) => card.doc));
    const now = Date.now();
    const n = cards.filter(([, c]) => due(c) <= now).length;
    for (const badge of badges) {
      badge.textContent = n ? String(n) : "";
    }
    const id = ctx.workspaces.current?.activeDocId;
    if (id) {
      markers.set(
        id,
        cards.filter(([, c]) => c.doc === id).map(([, c]) => c.block),
      );
    }
  };
  let soon: ReturnType<typeof setTimeout> | undefined;
  const updateSoon = () => {
    clearTimeout(soon);
    soon = setTimeout(update, 200);
  };
  ctx.onDispose(() => clearTimeout(soon));
  function watchCards(
    ws: Workspace,
    refresh: () => void,
    matches: (id: string) => boolean = () => true,
  ) {
    // Trash and Restore can change many notes in one transaction.
    let pending = false;
    let active = true;
    const changes = onInvalidate(ws, (id) => {
      if (pending || !cardDocs.has(id) || !matches(id)) {
        return;
      }
      pending = true;
      queueMicrotask(() => {
        pending = false;
        if (
          active &&
          !ctx.signal.aborted &&
          ctx.workspaces.current?.id === ws.id
        ) {
          refresh();
        }
      });
    });
    return {
      dispose() {
        active = false;
        changes.dispose();
      },
    };
  }
  /** Lines that were made from others since the start. See halves.ts. */
  const moves = new Map<string, string>();
  async function follow() {
    const ws = ctx.workspaces.current;
    const id = ws?.activeDocId;
    if (id === onScreen?.id) {
      return;
    }
    onScreen?.dispose();
    onScreen = undefined;
    if (!ws || !id) {
      return;
    }
    let stop: (() => void) | undefined;
    const current: Screen = (onScreen = {
      id,
      dispose: () => stop?.(),
    });
    const doc = await ctx.docs.get(ws, id);
    // The host frees a note after its last handle. The types do not have it.
    const release = () => (doc as Partial<Disposable>).dispose?.();
    if (onScreen !== current || ctx.signal.aborted) {
      return release();
    }
    current.doc = doc;
    const watching = keepWhole(ctx, ws, doc, moves);
    const changes = doc.onDidChange(({ added, changed, removed }) => {
      const ids = [...added, ...changed, ...removed];
      if (!ids.length || ids.some((id) => `${doc.id}:${id}` in lastDeck)) {
        updateSoon();
      }
    });
    stop = () => {
      watching.dispose();
      changes.dispose();
      release();
    };
    update();
  }
  const followed = () => {
    update();
    follow().catch((error) => ctx.log.warn("Flashcards of a note", error));
  };
  let open: AbortController | undefined;
  function close() {
    open?.abort();
    lines = undefined;
  }
  ctx.onDispose(close);
  function watch(ws: Workspace) {
    close();
    refused.clear();
    moves.clear();
    open = new AbortController();
    const watched = watchLines(ctx, ws, open.signal, updateSoon);
    lines = watched;
    ctx.docs.onDidChange(ws, ({ docId }) => watched.changed(docId));
    // Document subscriptions automatically end on workspace close.
    watchCards(ws, update);
    followed();
    finish(ctx, ws).catch((error) => ctx.log.warn("Unfinished card", error));
  }
  ctx.onDispose(() => onScreen?.dispose());
  const timer = setInterval(update, 60000);
  ctx.onDispose(() => clearInterval(timer));
  ctx.workspaces.onDidOpen(watch);
  ctx.workspaces.onDidClose(() => {
    close();
    followed();
  });
  ctx.docs.onDidChangeActive(followed);
  const saved = (keys: string[]) => {
    if (scheduleChanged(keys)) {
      update();
    }
  };
  ctx.storage.workspace.onDidChange(saved);
  // Older hosts do not have it.
  (ctx.storage as Partial<typeof ctx.storage>).user?.onDidChange(saved);
  if (ctx.workspaces.current) {
    watch(ctx.workspaces.current);
  }
  // A cloze or outline can render the same prompt after its stored fallback
  // changes. Keep both the source metadata and the displayed text for comparison.
  const metadata = (doc: DocHandle, id: string) =>
    JSON.stringify(doc.records(id).entries());
  async function compose(arg?: Json, edit = false) {
    const at = target(ctx, arg);
    const ws = ctx.workspaces.current!;
    const doc = await active(ctx);
    const block = await source(ctx, doc, at);
    if (!block) {
      return;
    }
    const key = `${doc.id}:${block.id}`;
    const ext = doc.records(block.id);
    await completeCards(ctx, ws, doc, [block.id], moves);
    // A line without a question or a text, or whose card went to another line,
    // is a place for another card.
    const hasCard = () =>
      isAsked(doc, block.id) && visibleCards(deck()).some(([at]) => at === key);
    if (hasCard()) {
      return editCard(key);
    }
    if (edit) {
      return ctx.ui.notify("This block has no flashcard");
    }
    const problem = readOnly(ctx, doc);
    if (problem) {
      return ctx.ui.notify(problem);
    }
    const original = metadata(doc, block.id);
    const selected =
      at?.selected?.trim() === block.text.trim() ? "" : at?.selected?.trim();
    const gap =
      selected && at
        ? { text: selected, offset: at.offset + at.selected.indexOf(selected) }
        : undefined;
    const front = gap && mask(block.text, gap);
    const children =
      !gap &&
      !!block.text.trim() &&
      block.children.some((id) => doc.block(id)?.text.trim());
    if (gap && !front) {
      throw Error("Selection changed. Select the answer again.");
    }
    const store = (question: string, answer?: string) => {
      const problem = readOnly(ctx, doc);
      if (problem) {
        throw Error(problem);
      }
      if (
        ctx.signal.aborted ||
        ctx.workspaces.current?.activeDocId !== doc.id ||
        doc.block(block.id)?.text !== block.text ||
        metadata(doc, block.id) !== original ||
        hasCard()
      ) {
        throw Error("Source changed. Reopen this block to make the card.");
      }
      const write = (created: string) =>
        doc.transact(() => {
          if (answer) {
            doc.setText(block.id, answer);
          }
          clearQuestion(ext);
          writeQuestion(
            doc,
            block.id,
            { question, cloze: gap, children: children || undefined },
            { created },
          );
        });
      const entry = { doc: doc.id, block: block.id, state: createEmptyCard() };
      savePair(
        ctx,
        ws,
        doc,
        () => createCard(ctx, key, entry, write),
        "Card saved",
      );
      const current = ctx.selection.get();
      if (
        gap &&
        at &&
        current?.id === at.id &&
        current.doc === at.doc &&
        current.offset === at.offset &&
        current.selected === at.selected
      ) {
        ctx.selection.set({
          ...current,
          offset: at.offset + at.selected.length,
          length: 0,
        });
      }
    };
    if (front) {
      return store(front);
    }
    if (children && block.text.trim()) {
      return store(block.text);
    }
    ctx.ui.openPanel(
      "Make flashcard",
      (el) => {
        el.className += " hsh-study";
        const question = ctx.ui.controls.field("Question");
        question.placeholder = "What do you want to remember?";
        question.autofocus = true;
        const answer = ctx.ui.controls.textarea("Answer");
        answer.rows = 3;
        answer.placeholder = "Write the answer here to add it to this block";
        const submit = action(
          "Save card",
          () => {
            if (!question.value.trim()) {
              return question.focus();
            }
            if (!block.text.trim() && !answer.value.trim()) {
              return answer.focus();
            }
            store(question.value.trim(), answer.value.trim() || undefined);
            ctx.ui.dismiss(el);
          },
          "newCard",
          "hsh-primary",
        );
        question.onkeydown = (e) => {
          if (e.key === "Enter" && !e.isComposing) {
            e.preventDefault();
            submit.click();
          }
        };
        el.append(
          question,
          element("span", "Answer · linked to this block", "hsh-muted"),
          block.text.trim() ? element("p", block.text, "hsh-source") : answer,
          submit,
        );
        return { dispose: () => el.replaceChildren() };
      },
      {
        blockId: block.id,
        width: 390,
        draft: `card:${doc.id}:${block.id}`,
      },
    );
  }
  function sourceCard(doc: DocHandle, id: string) {
    const block = doc.block(id);
    if (!block || !isAsked(doc, id)) {
      return;
    }
    return { doc, block, metadata: metadata(doc, id), ...content(doc, block) };
  }
  /** Without a card, `missing` says why. */
  async function read(ws: Workspace, entry: Card) {
    let doc: DocHandle;
    try {
      doc = await ctx.docs.get(ws, entry.doc);
    } catch (error) {
      if ((error as { code?: unknown }).code !== "permission_denied") {
        throw error;
      }
      refused.add(entry.doc);
      update();
      return { missing: "refused" } as const;
    }
    const card = sourceCard(doc, entry.block);
    if (card) {
      return { card };
    }
    // Hosts before SDK feature "doc-reads" do not know.
    if (doc.ready === false) {
      return { missing: "note" } as const;
    }
    const missing = doc.block(entry.block) ? "question" : "line";
    return { missing } as const;
  }
  const absences = {
    refused: [
      "No access",
      "You no longer have access to the note of this card.",
    ],
    note: [
      "Not downloaded yet",
      "The note of this card is not on this device. The card appears here once it is.",
    ],
  } as const;
  const waits =
    "This card has no question in its note right now. It comes back with its question, and nothing that you learned is lost.";
  // Both the FSRS schedule and the live answer can change while a dialog
  // is open. Only compare this card, so unrelated reviews can still merge.
  function unchanged(
    entry: Card,
    current: Card | undefined,
    card: ReturnType<typeof sourceCard>,
  ) {
    if (JSON.stringify(current) !== JSON.stringify(entry)) {
      return false;
    }
    if (!card) {
      return true;
    }
    const latest = sourceCard(card.doc, entry.block);
    return (
      latest?.metadata === card.metadata &&
      latest.question === card.question &&
      latest.answer === card.answer &&
      latest.invalid === card.invalid
    );
  }
  /** `save` returns why it did not save. The text then stays in the field. */
  function editQuestion(
    question: string,
    draft: string,
    save: (question: string) => string | undefined,
    closed: (saved: boolean) => void,
  ) {
    let saved = false;
    const mount = (el: HTMLElement) => {
      const form = element("form", "", "hsh-study");
      const field = ctx.ui.controls.field("Question");
      field.value = question;
      field.autofocus = true;
      const error = element("span", "");
      error.setAttribute("role", "alert");
      form.append(
        field,
        error,
        ctx.ui.controls.footer([
          action("Cancel", () => ctx.ui.dismiss(el)),
          ctx.ui.controls.button("Save question", {
            kind: "primary",
            submit: true,
          }),
        ]),
      );
      form.onsubmit = (event) => {
        event.preventDefault();
        const value = field.value.trim();
        if (!value) {
          return field.focus();
        }
        try {
          error.textContent = save(value) ?? "";
          saved = !error.textContent;
        } catch (reason) {
          ctx.log.warn("Could not save the question", reason);
          error.textContent =
            "The question could not be saved. Your text stays here. Try again.";
        }
        if (saved) {
          ctx.ui.dismiss(el);
        }
      };
      el.append(form);
      return {
        dispose() {
          el.replaceChildren();
          closed(saved);
        },
      };
    };
    ctx.ui.openPanel("Edit question", mount, { draft });
  }
  async function editCard(key: string) {
    const ws = ctx.workspaces.current;
    const entry = deck()[key];
    if (!ws || !entry || !ctx.docs.list(ws).includes(entry.doc)) {
      return;
    }
    const { card, missing } = await read(ws, entry);
    if (missing === "refused") {
      return ctx.ui.notify(absences.refused[1]);
    }
    if (ctx.signal.aborted || ws.id !== ctx.workspaces.current?.id) {
      return;
    }
    if (missing === "question" || missing === "line") {
      return ctx.ui.notify(waits);
    }
    ctx.ui.openPanel("Flashcard", (el) => {
      el.className += " hsh-study";
      const close = () => ctx.ui.dismiss(el);
      let stale = false;
      const invalidate = () => {
        stale = true;
        close();
      };
      const stop = ctx.workspaces.onDidClose(invalidate);
      // The note can arrive while the dialog is open.
      const changes = missing
        ? ctx.docs.onDidChange(ws, ({ docId }) => {
            if (docId === entry.doc && !stale) {
              invalidate();
              editCard(key).catch(ctx.log.error);
            }
          })
        : onInvalidate(ws, (id) => {
            if (id === entry.doc) {
              invalidate();
            }
          });
      const controls = element("div", "", "hsh-controls");
      const isCurrent = () =>
        !ctx.signal.aborted &&
        !stale &&
        ws.id === ctx.workspaces.current?.id &&
        unchanged(entry, deck()[key], card);
      const guard = () => {
        if (ctx.signal.aborted || stale) {
          return;
        }
        if (isCurrent()) {
          return deck();
        }
        close();
        ctx.ui.notify("Card changed. Reopen it to see the latest version.");
      };
      if (card) {
        const { doc, block, question, answer } = card;
        const ext = doc.records(block.id);
        const change = (write: () => void) => {
          const problem = readOnly(ctx, doc);
          if (problem) {
            return ctx.ui.notify(problem);
          }
          if (guard()) {
            doc.transact(write);
            close();
          }
        };
        el.append(
          element("h4", question),
          element("p", answer, "hsh-source"),
          element(
            "span",
            card.invalid
              ? "Source changed. Edit the question to use the current block as the answer."
              : due(entry) <= Date.now()
                ? "Due now"
                : `Next review: ${new Date(entry.state.due).toLocaleString()}`,
            "hsh-muted",
          ),
        );
        controls.append(
          action("Edit question", () => {
            const problem = readOnly(ctx, doc);
            if (problem) {
              return ctx.ui.notify(problem);
            }
            const save = (value: string) => {
              const problem = readOnly(ctx, doc);
              if (problem) {
                return problem;
              }
              if (!isCurrent()) {
                return "The card was changed or removed elsewhere, so your question is not saved. Your text stays here. Close this window to see the card as it is now.";
              }
              const { children, answer, answerSource } = readQuestion(ext);
              const kept = card.invalid
                ? {}
                : { children, answer, answerSource };
              const prompt = kept.children ? value : undefined;
              doc.transact(() =>
                writeQuestion(
                  doc,
                  block.id,
                  { ...kept, prompt, question: value },
                  entry,
                ),
              );
            };
            editQuestion(
              question,
              `question:${doc.id}:${block.id}`,
              save,
              (saved) => {
                if (saved || !isCurrent()) {
                  close();
                }
                // What was typed is a draft of the card that opens now.
                if (!saved && !isCurrent() && !ctx.signal.aborted) {
                  editCard(key).catch(ctx.log.error);
                }
              },
            );
          }),
          action(
            "Go to block",
            () => {
              if (!guard()) {
                return;
              }
              close();
              locate(ctx, entry.doc, entry.block);
            },
            "link",
          ),
          action("Reset schedule", async () => {
            if (!(await ctx.ui.confirm("Make this card due now?"))) {
              return;
            }
            const cards = guard();
            if (!cards) {
              return;
            }
            saveReview(ctx, key, entry, createEmptyCard());
            close();
            ctx.ui.notify("Card due now");
          }),
        );
        const others = otherQuestions(ext);
        if (others.length) {
          const choose = (text: string, write: () => void) => {
            const keep = action("Keep this one", () => change(write));
            keep.setAttribute("aria-label", `Keep this one: ${text}`);
            const row = element("div", "", "hsh-choice");
            row.append(element("p", text), keep);
            el.append(row);
          };
          el.append(
            element(
              "span",
              others.length === 1
                ? "Two cards were made from this line at the same time. Keep one, and the other is removed. Undo in the note brings it back."
                : `${others.length + 1} cards were made from this line at the same time. Keep one, and the others are removed. Undo in the note brings them back.`,
              "hsh-muted",
            ),
          );
          choose(question, () => keepShown(ext));
          for (const { card: other } of others) {
            choose(other.question!, () => {
              showQuestion(ext, other);
              keepShown(ext);
            });
          }
        }
      } else {
        const [name, explanation] = absences.note;
        el.append(
          element("p", name),
          element("span", explanation, "hsh-muted"),
        );
      }
      const remove = action(
        "Remove card",
        async () => {
          const { doc } = card!;
          const problem = readOnly(ctx, doc);
          if (problem) {
            return ctx.ui.notify(problem);
          }
          if (
            !(await ctx.ui.confirm(
              "Remove this card? The source block is kept.",
            ))
          ) {
            return;
          }
          if (stale || ctx.signal.aborted || !guard()) {
            return;
          }
          removeCard(ctx, key, () =>
            doc.transact(() => clearQuestion(doc.records(entry.block))),
          );
          close();
          ctx.ui.notify("Card removed");
        },
        undefined,
        "hsh-danger",
      );
      if (card) {
        controls.append(remove);
      }
      el.append(controls);
      return {
        dispose() {
          stale = true;
          stop.dispose();
          changes.dispose();
          el.replaceChildren();
        },
      };
    });
  }
  function study(documentOnly = false, manage = false) {
    const ws = ctx.workspaces.current;
    if (!ws || (documentOnly && !ws.activeDocId)) {
      return;
    }
    ctx.ui.openPanel("Flashcards", (el, dialog) => {
      el.className += " hsh-study";
      const controls = element("div", "", "hsh-controls");
      const body = element("div", "", "hsh-study");
      const workspace = action(
        "Workspace",
        () => scope(false),
        undefined,
        "hsh-tab",
      );
      const here = action(
        "This document",
        () => scope(true),
        undefined,
        "hsh-tab",
      );
      here.disabled = !ws.activeDocId;
      const mode = action(
        "",
        () => {
          manage = !manage;
          scope(documentOnly);
        },
        undefined,
        "hsh-tab",
      );
      mode.style.marginInlineStart = "auto";
      const segment = element("div", "", "hsh-segment");
      segment.setAttribute("role", "group");
      segment.setAttribute("aria-label", "Review scope");
      segment.append(workspace, here);
      controls.append(segment, mode);
      el.append(controls, body);
      let revision = 0;
      let redraw: (() => void) | undefined;
      let searchTimer: ReturnType<typeof setTimeout> | undefined;
      function scope(local: boolean) {
        clearTimeout(searchTimer);
        documentOnly = local;
        workspace.setAttribute("aria-pressed", String(!local));
        here.setAttribute("aria-pressed", String(local));
        mode.textContent = manage ? "Review" : "Manage";
        const docId = local ? ws!.activeDocId : undefined;
        const sortedCards = () => {
          const { cards, waiting } = sorted(deck(), docId);
          return {
            items: cards.sort(([, a], [, b]) => due(a) - due(b)),
            waiting,
          };
        };
        body.replaceChildren();
        const ticket = ++revision;
        if (docId && refused.has(docId)) {
          redraw = undefined;
          body.append(
            element(
              "p",
              "You no longer have access to this note, so its cards are not shown.",
              "hsh-empty",
            ),
          );
          return;
        }
        if (manage) {
          const search = ctx.ui.controls.field("Find a card", {
            type: "search",
          });
          search.placeholder = "Find a card…";
          const list = element("div", "", "hsh-results");
          body.append(search, list);
          let seq = 0;
          const draw = async () => {
            const current = ++seq;
            const term = search.value.toLowerCase().trim();
            list.replaceChildren();
            let count = 0;
            let { items, waiting } = sortedCards();
            for (const [key, entry] of items) {
              const { card: info, missing } = await read(ws!, entry);
              if (ticket !== revision || current !== seq) {
                return;
              }
              if (missing === "refused") {
                continue;
              }
              if (missing === "line" || missing === "question") {
                waiting++;
                continue;
              }
              const question = info?.question ?? absences.note[0];
              if (!question.toLowerCase().includes(term)) {
                continue;
              }
              const when =
                due(entry) <= Date.now()
                  ? "Due"
                  : new Date(entry.state.due).toLocaleDateString();
              const row = result(question, when, "cards", () => {
                dialog.close();
                return editCard(key);
              });
              list.append(row);
              if (++count === 20) {
                if (items.length > count) {
                  list.append(
                    element(
                      "div",
                      "Search to narrow down more cards.",
                      "hsh-muted",
                    ),
                  );
                }
                break;
              }
            }
            if (!count) {
              list.append(element("div", "No matching cards", "hsh-empty"));
            }
            if (waiting && !term) {
              const text =
                waiting === 1
                  ? "1 card without a question is not shown. It comes back with its question."
                  : `${waiting} cards without a question are not shown. Each comes back with its question.`;
              list.append(element("div", text, "hsh-muted"));
            }
          };
          const refresh = () => {
            clearTimeout(searchTimer);
            void draw().catch(ctx.log.error);
          };
          redraw = refresh;
          search.oninput = () => {
            // Cancel the current scan immediately. Resolving each matching
            // question can require opening a different document.
            seq++;
            list.replaceChildren();
            clearTimeout(searchTimer);
            searchTimer = setTimeout(refresh, 120);
          };
          search.onkeydown = (event) => {
            if (!event.isComposing && event.key === "ArrowDown") {
              event.preventDefault();
              list.querySelector("button")?.focus();
            }
          };
          navigateResults(list, search);
          redraw();
          return;
        }
        redraw = undefined;
        const { items } = sortedCards();
        const queue = items.filter(([, c]) => due(c) <= Date.now());
        let skipped = 0;
        const next = async (position: number) => {
          for (let i = position; i < queue.length; i++) {
            if (ticket !== revision) {
              return;
            }
            const [key, entry] = queue[i];
            const { card, missing } = await read(ws!, entry);
            if (ticket !== revision) {
              return;
            }
            // Neither is something that the person can put right.
            if (missing && missing !== "note") {
              continue;
            }
            if (!card || card.invalid) {
              skipped++;
              continue;
            }
            const row = element("div", "", "hsh-controls");
            const progress = element("div", "", "hsh-progress");
            const bar = element("div", "");
            bar.style.width = `${(100 * i) / queue.length}%`;
            progress.append(bar);
            row.append(
              element(
                "span",
                `${i + 1} of ${queue.length}`,
                "hsh-muted hsh-count",
              ),
              action(
                "Go to block",
                () => {
                  dialog.close();
                  locate(ctx, entry.doc, entry.block);
                },
                "link",
                "hsh-tab",
              ),
            );
            const keys = hints([["Space", "Show answer"]]);
            const reveal = action(
              "Show answer",
              () => {
                const answer = element("p", card.answer, "hsh-answer");
                answer.dir = "auto";
                const grades = element("div", "", "hsh-controls hsh-grades");
                const now = new Date();
                const options = scheduler.repeat(entry.state, now);
                for (const grade of [
                  Rating.Again,
                  Rating.Hard,
                  Rating.Good,
                  Rating.Easy,
                ] as const) {
                  const button = action(
                    Rating[grade],
                    () => {
                      const cards = deck();
                      if (
                        ticket !== revision ||
                        ctx.workspaces.current?.id !== ws!.id ||
                        !unchanged(entry, cards[key], card)
                      ) {
                        return ctx.ui.notify(
                          "Card changed. Reopen review to see the latest version.",
                        );
                      }
                      const state = scheduler.repeat(entry.state, new Date())[
                        grade
                      ].card;
                      saveReview(ctx, key, entry, state);
                      body.replaceChildren();
                      return next(i + 1);
                    },
                    undefined,
                    grade === Rating.Good ? "hsh-primary" : "",
                  );
                  button.title = `${grade} · ${options[grade].card.due.toLocaleString()}`;
                  button.setAttribute("aria-label", Rating[grade]);
                  button.append(
                    element("small", interval(+options[grade].card.due - +now)),
                  );
                  grades.append(button);
                }
                reveal.replaceWith(answer, grades);
                keys.replaceWith(hints([["1 – 4", "Rate your answer"]]));
              },
              undefined,
              "hsh-primary",
            );
            reveal.dataset.reveal = "";
            const prompt = element("div", "", "hsh-review");
            const question = element("h4", card.question);
            question.dir = "auto";
            prompt.append(question);
            body.replaceChildren(
              ...(queue.length > 1 ? [progress] : []),
              row,
              prompt,
              reveal,
              keys,
            );
            return;
          }
          const left = visibleCards(deck(), docId);
          const nextDue = left.reduce(
            (earliest, [, card]) => Math.min(earliest, due(card)),
            Infinity,
          );
          body.replaceChildren(
            element(
              "h4",
              position
                ? "Review complete"
                : left.length
                  ? "No cards due"
                  : "Make a card while writing",
            ),
            element(
              "span",
              skipped
                ? `Skipped ${skipped}. Check missing or changed sources in Manage.`
                : Number.isFinite(nextDue)
                  ? `Next review: ${new Date(nextDue).toLocaleString()}`
                  : "Select an answer and tap the card icon, or type /flashcard in a paragraph.",
              "hsh-muted",
            ),
            action("Done", () => dialog.close(), undefined, "hsh-primary"),
          );
        };
        void next(0).catch(ctx.log.error);
      }
      dialog.onKeyDown((e) => {
        if (
          manage ||
          e.isComposing ||
          e.repeat ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey
        ) {
          return;
        }
        const key = Number(e.key);
        const btn =
          e.code === "Space"
            ? body.querySelector<HTMLButtonElement>("[data-reveal]")
            : body.querySelectorAll<HTMLButtonElement>(".hsh-grades button")[
                key - 1
              ];
        if (btn) {
          e.preventDefault();
          e.stopPropagation();
          btn.click();
        }
      });
      scope(documentOnly);
      const stop = ctx.workspaces.onDidClose(() => dialog.close());
      const changes = watchCards(
        ws,
        () => {
          if (redraw) {
            redraw();
          } else {
            scope(documentOnly);
          }
        },
        (id) => !documentOnly || id === ws.activeDocId,
      );
      return {
        dispose() {
          revision++;
          clearTimeout(searchTimer);
          stop.dispose();
          changes.dispose();
          el.replaceChildren();
        },
      };
    });
  }
  ctx.commands.register("flashcards.add", (arg) => compose(arg));
  registerAIDrafts(ctx);
  ctx.commands.register("flashcards.edit", (arg) => compose(arg, true));
  ctx.commands.register("flashcards.review", () => study());
  ctx.commands.register("flashcards.document", () => study(true));
  ctx.commands.register("flashcards.manage", () => study(false, true));
  ctx.ui.slots.register("flashcards.due", (el) => {
    const open = action(
      "Flashcards",
      () => {
        ctx.ui.dismiss(el);
        study();
      },
      "cards",
      "hsh-nav",
    );
    const badge = element("span", "", "hsh-due");
    open.append(badge);
    badges.add(badge);
    el.append(open);
    update();
    return {
      dispose() {
        badges.delete(badge);
        open.remove();
      },
    };
  });
}
