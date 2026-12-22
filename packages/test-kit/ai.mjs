const fixtures = new WeakMap();

function error(code) {
  return Object.assign(new Error("Synthetic AI outcome"), {
    name: "AIError",
    code,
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
  let availability = { available: true };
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
        chunks: response.chunks?.slice(),
        events: response.events && structuredClone(response.events),
      });
    },
    setAvailability(value) {
      availability = structuredClone(value);
    },
  };
  fixtures.set(fixture, {
    availability: async () => ({ ...availability }),
    async *stream(input, scope, signal) {
      const response = responses.shift();
      if (!response) throw new Error("No AI fixture response queued");
      calls.push({ ...structuredClone(input), scope: { ...scope }, signal });
      if (response.wait) await wait(response.wait, signal);
      for (const event of response.events ??
        (response.chunks ?? []).map((text) => ({ type: "text", text }))) {
        if (signal.aborted) throw error("cancelled");
        yield event;
      }
      if (response.outcome === "interrupted") return;
      if (response.outcome && response.outcome !== "complete")
        throw error(response.outcome);
      yield { type: "complete" };
    },
  });
  return fixture;
}

export function bindAI(fixture, online) {
  if (!fixture) return;
  const adapter = fixtures.get(fixture);
  if (!adapter) throw new Error("Use createAI() for the AI fixture");
  return {
    ...adapter,
    availability: async () =>
      online()
        ? adapter.availability()
        : { available: false, reason: "offline" },
  };
}
