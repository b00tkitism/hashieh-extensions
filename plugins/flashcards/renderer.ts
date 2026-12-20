import { fsrs, createEmptyCard, Rating, type CardInput } from "ts-fsrs";
import type { Json, PluginContext } from "@affine-ext/api";
import { active, choose, title } from "../../shared/ui";
import { action, actionsCSS } from "../../shared/actions";
type Deck = Record<string, { doc: string; block: string; state: CardInput }>;
export function activate(ctx: PluginContext) {
  ctx.ui.injectStyle(
    actionsCSS +
      `
    .hsh-review { text-align:center }
    .hsh-review h4 { font-size:19px; line-height:1.4; font-weight:550; margin:12px 0 22px }
    .hsh-review p { padding:18px 0; margin:0 0 16px; border-top:1px solid var(--ext-line); white-space:pre-wrap }
    .hsh-review .hsh-controls button { flex:1; padding-inline:5px }
  `,
  );
  const scheduler = fsrs();
  const deck = () => (ctx.storage.workspace.get("deck") ?? {}) as unknown as Deck;
  const save = (cards: Deck) =>
    ctx.storage.workspace.set("deck", JSON.parse(JSON.stringify(cards)) as Json);
  const add = async () => {
    const doc = await active(ctx),
      block = await choose(ctx, doc);
    if (!block) return;
    const question = (
      await ctx.ui.input(
        "Question (the selected block is the answer)",
        String(doc.ext(block.id).get("question") ?? ""),
      )
    )?.trim();
    if (!question) return;
    doc.transact(() => doc.ext(block.id).set("question", question));
    const cards = deck();
    cards[`${doc.id}:${block.id}`] ??= { doc: doc.id, block: block.id, state: createEmptyCard() };
    save(cards);
    ctx.ui.notify("Card saved");
  };
  const manage = async () => {
    const ws = ctx.workspaces.current;
    if (!ws) throw Error("Open a workspace first");
    const docs = new Set(ctx.docs.list(ws));
    const cards = Object.entries(deck()).sort(
      ([, a], [, b]) => +new Date(a.state.due) - +new Date(b.state.due),
    );
    const choices = new Map<string, string>();
    for (const [key, { doc, block, state }] of cards) {
      const handle = docs.has(doc) ? await ctx.docs.get(ws, doc) : undefined;
      const question = handle?.block(block) && handle.ext(block).get("question");
      const due = new Date(state.due);
      choices.set(
        `${due.getTime() <= Date.now() ? "Due" : due.toLocaleString()} · ${question || "Missing source"} · ${key}`,
        key,
      );
    }
    if (!choices.size) return ctx.ui.notify("No flashcards yet");
    const key = choices.get((await ctx.ui.quickPick([...choices.keys()])) ?? "");
    if (!key || ws.id !== ctx.workspaces.current?.id) return;
    const action = await ctx.ui.quickPick(["Edit question", "Reset schedule", "Remove card"]);
    if (!action || ws.id !== ctx.workspaces.current?.id) return;
    const entry = deck()[key];
    if (!entry) return;
    const doc = ctx.docs.list(ws).includes(entry.doc)
      ? await ctx.docs.get(ws, entry.doc)
      : undefined;
    const ext = doc?.block(entry.block) ? doc.ext(entry.block) : undefined;
    if (action === "Edit question") {
      if (!ext) throw Error("Source block no longer exists");
      const value = (await ctx.ui.input("Question", String(ext.get("question") ?? "")))?.trim();
      if (value) doc?.transact(() => ext.set("question", value));
      return;
    }
    if (!(await ctx.ui.confirm(`${action}? The source block is kept.`))) return;
    if (ws.id !== ctx.workspaces.current?.id) return;
    const current = deck();
    if (!current[key]) return;
    if (action === "Reset schedule") current[key].state = createEmptyCard();
    else {
      if (ext) doc?.transact(() => ext.delete("question"));
      delete current[key];
    }
    save(current);
    ctx.ui.notify(action === "Reset schedule" ? "Card due now" : "Card removed");
  };
  const review = async () => {
    const ws = ctx.workspaces.current;
    if (!ws) return;
    const documents = new Set(ctx.docs.list(ws));
    const due = Object.entries(deck()).sort(
      ([, a], [, b]) => +new Date(a.state.due) - +new Date(b.state.due),
    );
    for (const [key, entry] of due) {
      if (new Date(entry.state.due).getTime() > Date.now()) continue;
      if (!documents.has(entry.doc)) continue;
      const doc = await ctx.docs.get(ws, entry.doc);
      const block = doc.block(entry.block),
        question = doc.ext(entry.block).get("question");
      if (!block || !question) continue;
      return ctx.ui.openPanel("Review", (el) => {
        el.classList.add("hsh-review");
        title(el, String(question));
        const reveal = action(
          "Show answer",
          () => {
            reveal.remove();
            const answer = document.createElement("p");
            answer.textContent = doc.block(entry.block)?.text ?? "Source block removed";
            const grades = document.createElement("div");
            grades.className = "hsh-controls";
            el.append(answer, grades);
            for (const grade of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const) {
              grades.append(
                action(
                  Rating[grade],
                  () => {
                    if (ctx.workspaces.current?.id !== ws.id) throw Error("Workspace changed");
                    const cards = deck();
                    if (
                      !doc.block(entry.block) ||
                      JSON.stringify(cards[key]?.state) !== JSON.stringify(entry.state)
                    )
                      throw Error("Card changed. Reopen review to see the latest version.");
                    const next = scheduler.repeat(entry.state, new Date())[grade].card;
                    save({ ...cards, [key]: { ...entry, state: next } });
                    el.closest("dialog")?.close();
                    ctx.ui.notify(`Next review: ${next.due.toLocaleString()}`);
                  },
                  undefined,
                  grade === Rating.Good ? "hsh-primary" : "",
                ),
              );
            }
          },
          undefined,
          "hsh-primary",
        );
        el.append(reveal);
        return { dispose: () => el.replaceChildren() };
      });
    }
    ctx.ui.notify("No cards due");
  };
  ctx.commands.register("flashcards.add", add);
  ctx.commands.register("flashcards.review", review);
  ctx.commands.register("flashcards.manage", manage);
  ctx.ui.slots.register("flashcards.due", (el) => {
    const tools = document.createElement("div");
    tools.className = "hsh-tools";
    tools.append(
      action("New flashcard", add, "newCard", "hsh-nav"),
      action("Review cards", review, "review", "hsh-nav"),
      action("Manage cards", manage, "cards", "hsh-nav"),
    );
    el.append(tools);
    return { dispose: () => tools.remove() };
  });
}
