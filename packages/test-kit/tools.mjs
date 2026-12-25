function unavailable(code = "tool_unavailable") {
  return Object.assign(new Error("Test tool context is unavailable"), {
    name: "AIError",
    code,
  });
}

export function createTools(peer, prepareAIEdit) {
  let runtime;
  let identity;
  let epoch = 0;
  // How often each part of the editor changed that a tool can depend on.
  let changes = { document: 0, selection: 0, editor: 0 };
  let session = new AbortController();
  const reviews = new Map();
  const current = () => {
    peer.check();
    if (!runtime || !identity) throw unavailable();
    return runtime;
  };
  const forget = (id) => {
    const review = reviews.get(id);
    reviews.delete(id);
    review?.unsubscribe?.();
  };
  const controls = (id) => {
    current();
    const review = reviews.get(id);
    if (!review) throw unavailable("stale_proposal");
    return review.controls;
  };
  function cancel() {
    session.abort();
    session = new AbortController();
  }
  function detach() {
    epoch++;
    cancel();
    if (identity) runtime?.proposals?.endSession(identity.sessionId);
    for (const id of reviews.keys()) forget(id);
    runtime = undefined;
    identity = undefined;
  }
  function handle(id) {
    const review = reviews.get(id);
    if (!review) return;
    // A review that a plugin asked for is forgotten once it has ended.
    const state = () => api.proposal(id) ?? structuredClone(review.state);
    return {
      id,
      preview: structuredClone(review.preview),
      state,
      async approve() {
        if (review.ended) throw unavailable("stale_proposal");
        await controls(id).confirm();
        return state();
      },
      reject() {
        controls(id).reject();
      },
      async undo() {
        await controls(id).undo();
        return state();
      },
    };
  }
  /** The page of the chat has no note beside it. */
  const place = ({ withoutNote } = {}) => {
    if (!withoutNote) return identity;
    const { docId: _docId, ...rest } = identity;
    return rest;
  };
  const api = {
    list(options) {
      const host = current();
      return host.ai.list(place(options));
    },
    // Like the app: Stop ends a call that runs. What a finished one proposed stays.
    async invoke(tool, input, options = {}) {
      const host = current();
      if (!peer.online) throw unavailable("offline");
      if (!tool || typeof tool.id !== "string" || typeof tool.revision !== "string") {
        throw unavailable("invalid_request");
      }
      const revision = epoch;
      const before = changes;
      const call = new AbortController();
      const signals = [session.signal, options.signal].filter(Boolean);
      const stop = () => call.abort();
      if (signals.some(({ aborted }) => aborted)) stop();
      for (const signal of signals) signal.addEventListener("abort", stop);
      try {
        return await host.ai.invoke(
          {
            ...place(options),
            show: options.onDisplay,
            signal: call.signal,
            requestId: options.requestId ?? crypto.randomUUID(),
            current: (scope = "editor") =>
              runtime === host &&
              epoch === revision &&
              peer.online &&
              !peer.closed &&
              (scope === "session" || changes[scope] === before[scope]),
          },
          tool.id,
          tool.revision,
          input,
        );
      } finally {
        for (const signal of signals) signal.removeEventListener("abort", stop);
      }
    },
    proposal(id) {
      return current().proposals.state(id);
    },
    review(id) {
      current().proposals.review(id);
      return handle(id);
    },
    reviews() {
      current();
      return [...reviews.values()].filter(({ ended }) => !ended).map(({ id }) => handle(id));
    },
    cancel() {
      peer.check();
      cancel();
    },
    invalidate(part = "editor") {
      current();
      if (part === "session") epoch++;
      else if (!Object.hasOwn(changes, part)) throw unavailable("invalid_request");
      // A tool that prepares an edit depends on everything while it runs.
      else changes = { ...changes, [part]: changes[part] + 1, editor: changes.editor + 1 };
      identity = { ...identity, editorStateId: crypto.randomUUID() };
    },
  };
  return {
    api,
    options: {
      aiEdits: (...args) => prepareAIEdit(current().binding, "test:reviewed-ai")(...args),
      aiReview(state, preview, reviewControls) {
        const review = {
          id: state.id,
          state,
          preview: structuredClone(preview),
          controls: reviewControls,
        };
        reviews.set(state.id, review);
        review.unsubscribe = reviewControls.subscribe((next) => {
          if (next.id !== state.id) return;
          review.state = next;
          review.ended = !["pending", "reviewing", "applying"].includes(next.status);
          // What was applied can still be undone, also if the action failed then.
          const isWritten = next.status === "applied" || !!next.notice;
          if (review.ended && !isWritten) forget(next.id);
        });
        return { dispose: () => forget(state.id) };
      },
    },
    bind(host) {
      detach();
      runtime = host;
      identity = {
        account: peer.account,
        workspaceId: host.binding.current.id,
        docId: host.binding.activeDocId,
        sessionId: crypto.randomUUID(),
        clientId: crypto.randomUUID(),
        editorStateId: crypto.randomUUID(),
      };
    },
    detach,
    cancel,
    /** The editor shows another note, which tools are now about. */
    navigate() {
      if (!runtime || !identity) return;
      const { document, selection, editor } = changes;
      changes = { document: document + 1, selection: selection + 1, editor: editor + 1 };
      identity = {
        ...identity,
        docId: runtime.binding.activeDocId,
        editorStateId: crypto.randomUUID(),
      };
    },
  };
}
