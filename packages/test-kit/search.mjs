// Answers of the note index for `ctx.search`. A test gives them; the host still
// leaves out notes that are in Trash or refused.

const answer = (value, args) =>
  typeof value === "function" ? value(...args) : value;

export function createSearch() {
  const calls = [];
  const watchers = new Set();
  let query;
  let references;
  let indexing = false;

  const fixture = {
    /** Every query and reference query, in order. */
    get calls() {
      return structuredClone(calls);
    },
    /** Items for `ctx.search.query`, or `(text, options) => items`. */
    respond(items) {
      query = items;
    },
    /** Items for `ctx.search.references`, or `(query) => items`. */
    references(items) {
      references = items;
    },
    /** As while the index is built. `onDidChangeIndex` hears about it. */
    setIndexing(value) {
      indexing = !!value;
      for (const watch of watchers) watch({ indexing });
    },
  };

  const host = {
    async search(_workspace, text, { signal: _signal, ...options }) {
      calls.push(structuredClone({ text, options }));
      if (query === undefined) throw new Error("No search answer was set");
      const items = await answer(query, [text, options]);
      return { items: structuredClone(items), indexing };
    },
    async references(_workspace, { signal: _signal, ...request }) {
      calls.push(structuredClone({ references: request }));
      if (references === undefined) throw new Error("No references were set");
      const items = await answer(references, [request]);
      return { items: structuredClone(items), complete: !indexing };
    },
    watchIndex(_workspace, changed) {
      watchers.add(changed);
      queueMicrotask(() => watchers.has(changed) && changed({ indexing }));
      return () => watchers.delete(changed);
    },
  };
  return { fixture, host };
}
