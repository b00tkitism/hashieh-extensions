import { fsrs, createEmptyCard, Rating, type CardInput } from "ts-fsrs";
import type { Json, PluginContext } from "@affine-ext/api";
import { active, button, choose, title } from "../../shared/ui";
type Deck = Record<string, { doc: string; block: string; state: CardInput }>;
export function activate(ctx: PluginContext) {
  const scheduler = fsrs();
  const deck = () => (ctx.storage.workspace.get("deck") ?? {}) as unknown as Deck;
  const save = (cards: Deck) =>
    ctx.storage.workspace.set("deck", JSON.parse(JSON.stringify(cards)) as Json);
  const add = async () => {
    const doc = await active(ctx),
      block = await choose(ctx, doc);
    if (!block) return;
    const question = await ctx.ui.input("Question (the selected block is the answer)");
    if (!question) return;
    doc.transact(() => doc.ext(block.id).set("question", question));
    const cards = deck();
    cards[`${doc.id}:${block.id}`] ??= { doc: doc.id, block: block.id, state: createEmptyCard() };
    save(cards);
    ctx.ui.notify("Card saved");
  };
  const review = async () => {
    const ws = ctx.workspaces.current;
    if (!ws) return;
    for (const [key, entry] of Object.entries(deck())) {
      if (new Date(entry.state.due).getTime() > Date.now()) continue;
      if (!ctx.docs.list(ws).includes(entry.doc)) continue;
      const doc = await ctx.docs.get(ws, entry.doc);
      const block = doc.block(entry.block),
        question = doc.ext(entry.block).get("question");
      if (!block || !question) continue;
      const results = scheduler.repeat(entry.state, new Date());
      return ctx.ui.openPanel("Review", (el) => {
        title(el, String(question));
        const reveal = button("Show answer", () => {
          reveal.remove();
          const answer = document.createElement("p");
          answer.textContent = block.text;
          el.append(answer);
          for (const grade of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const) {
            el.append(
              button(Rating[grade], () => {
                if (ctx.workspaces.current?.id !== ws.id) throw Error("Workspace changed");
                save({ ...deck(), [key]: { ...entry, state: results[grade].card } });
                el.closest("dialog")?.close();
                ctx.ui.notify(`Next review: ${results[grade].card.due.toLocaleString()}`);
              }),
            );
          }
        });
        el.append(reveal);
        return { dispose: () => el.replaceChildren() };
      });
    }
    ctx.ui.notify("No cards due");
  };
  ctx.commands.register("flashcards.add", add);
  ctx.commands.register("flashcards.review", review);
  ctx.ui.slots.register("flashcards.due", (el) => {
    el.append(button("New flashcard", add), button("Review cards", review));
    return { dispose: () => el.replaceChildren() };
  });
}
