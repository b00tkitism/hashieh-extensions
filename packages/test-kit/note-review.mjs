/** Trusted test answers. The plugin cannot install one or supply IDs. */
export function noteReview() {
  const handlers = new Map();

  function register(id, signal, review) {
    if (typeof review?.approve !== "function")
      throw new Error("Provide an approve callback");
    if (handlers.has(id)) throw new Error("A note review is already active");
    const selection = review.selection ? [...review.selection] : [];
    const answer = { selection, approve: review.approve };
    const dispose = () => {
      if (handlers.get(id) === answer) handlers.delete(id);
      signal.removeEventListener("abort", dispose);
    };
    signal.throwIfAborted();
    handlers.set(id, answer);
    signal.addEventListener("abort", dispose, { once: true });
    return { dispose };
  }

  return {
    register,
    options: {
      async select({ owner, signal, load }) {
        const answer = handlers.get(owner.id);
        if (!answer?.selection.length) return null;
        const chosen = new Map();
        let cursor;
        for (let count = 0; count < 100; count++) {
          const page = await load(cursor, signal);
          try {
            if (handlers.get(owner.id) !== answer) return null;
            signal.throwIfAborted();
            page.signal?.throwIfAborted();
            page.validate?.();
            for (const item of page.items) {
              if (answer.selection.includes(item.id)) chosen.set(item.id, item);
            }
            if (answer.selection.every((id) => chosen.has(id)))
              return answer.selection.map((id) => chosen.get(id));
            if (!page.nextAfter) break;
            cursor = page.nextAfter;
          } finally {
            page.dispose?.();
          }
        }
        throw new Error("A requested note, folder or collection was not offered");
      },
      async approve(question) {
        const { owner, scope, actions, workspace, target, notes, sample, signal } =
          question;
        const answer = handlers.get(owner.id);
        if (!answer) return false;
        const allowed = await answer.approve({
          pluginId: owner.id,
          workspaceId: workspace.id,
          scope,
          actions: [...actions],
          ...(target && { target: { ...target } }),
          notes: notes.map((row) => ({ ...row })),
          sample,
          signal,
        });
        return (
          !signal.aborted &&
          handlers.get(owner.id) === answer &&
          allowed === true
        );
      },
    },
  };
}
