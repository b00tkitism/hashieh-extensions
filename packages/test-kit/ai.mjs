const fixtures = new WeakMap();

function error(code, retryAfterMs) {
  return Object.assign(new Error("Synthetic AI outcome"), {
    name: "AIError",
    code,
    ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
  });
}

function wait(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(error("cancelled"));
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export function createAI() {
  const responses = [];
  const calls = [];
  const listeners = new Set();
  let quota;
  let hits;
  let availability = { available: true };
  let hasChat = true;
  const drafts = [];
  const fixture = {
    get calls() {
      return calls.map(({ signal, ...request }) => ({
        ...structuredClone(request),
        signal,
      }));
    },
    enqueue(response) {
      responses.push({
        ...response,
        chunks: response.chunks?.map((chunk) => (typeof chunk === "string" ? chunk : { ...chunk })),
        events: response.events && structuredClone(response.events),
        toolCalls: response.toolCalls && structuredClone(response.toolCalls),
      });
    },
    get drafts() {
      return structuredClone(drafts);
    },
    setChat(value) {
      hasChat = value;
    },
    setAvailability(value) {
      availability = structuredClone(value);
      for (const listener of listeners) listener();
    },
    setQuota(value) {
      quota = structuredClone(value);
    },
    setSearchHits(value) {
      hits = structuredClone(value);
    },
  };
  function next(input, scope, signal) {
    const response = responses.shift();
    if (!response) throw new Error("No AI fixture response queued");
    calls.push({ ...structuredClone(input), scope: { ...scope }, signal });
    return response;
  }
  async function* play(response, events, end, signal) {
    if (response.wait) await wait(response.wait, signal);
    for (const { wait: hold, ...event } of events) {
      // A piece that a test holds back arrives when it lets it.
      if (hold) await wait(hold, signal);
      if (signal.aborted) throw error("cancelled");
      yield event;
    }
    if (response.outcome === "interrupted") return;
    if (response.outcome && response.outcome !== "complete")
      throw error(response.outcome, response.retryAfterMs);
    yield end;
  }
  const textEvents = ({ chunks = [] }) =>
    chunks.map((chunk) =>
      typeof chunk === "string"
        ? { type: "text", text: chunk }
        : { type: "text", text: chunk.text, wait: chunk.wait },
    );
  fixtures.set(fixture, {
    availability: async () => ({ ...availability }),
    async *stream(input, scope, signal) {
      const response = next(input, scope, signal);
      const events = response.events ?? textEvents(response);
      yield* play(response, events, { type: "complete" }, signal);
    },
    async *chat(input, scope, signal) {
      const response = next(input, scope, signal);
      const { toolCalls = [], usage } = response;
      const events = response.events ?? [
        ...textEvents(response),
        ...toolCalls.map((call) => ({ type: "tool-call", ...call })),
        ...("object" in response ? [{ type: "object", value: response.object }] : []),
      ];
      const reason = toolCalls.length ? "tool-calls" : "stop";
      const end = { type: "complete", reason, ...(usage ? { usage } : {}) };
      yield* play(response, events, end, signal);
    },
    async openChat({ prompt, markdown }) {
      if (hasChat) drafts.push({ prompt, context: markdown });
      return hasChat;
    },
    quota: async () => quota,
    search: async (_query, limit) => {
      if (!hits) throw error("unavailable");
      return hits.slice(0, limit);
    },
    problem: () => (availability.available ? undefined : availability.reason),
    watch(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
  return fixture;
}

/** `watchOnline` calls the listener after each change of `online()`. */
export function bindAI(fixture, online, watchOnline) {
  if (!fixture) return;
  const adapter = fixtures.get(fixture);
  if (!adapter) throw new Error("Use createAI() for the AI fixture");
  const connected =
    (run) =>
    async (...values) => {
      if (!online()) throw error("offline");
      return await run(...values);
    };
  return {
    ...adapter,
    availability: async () =>
      online() ? adapter.availability() : { available: false, reason: "offline" },
    quota: connected(adapter.quota),
    search: connected(adapter.search),
    problem: () => (online() ? adapter.problem() : "offline"),
    watch(listener) {
      const stops = [adapter.watch(listener), watchOnline(listener)];
      return () => stops.forEach((stop) => stop());
    },
  };
}
