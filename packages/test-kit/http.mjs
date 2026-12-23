const fixtures = new WeakMap();
const redirects = new Set([301, 302, 303, 307, 308]);

function address(value) {
  const url = new URL(value);
  url.hash = "";
  return url.href;
}

function wait(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise)
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

function encode(body, headers) {
  if (
    body === undefined ||
    body === null ||
    typeof body === "string" ||
    ArrayBuffer.isView(body) ||
    body instanceof ReadableStream
  ) {
    return body;
  }
  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return JSON.stringify(body);
}

export function createHTTP() {
  const queue = [];
  const calls = [];
  let handler;
  const fixture = {
    get calls() {
      return calls.map((call) => ({ ...call, headers: { ...call.headers } }));
    },
    enqueue(response) {
      queue.push({ ...response, url: response.url && address(response.url) });
    },
    handle(callback) {
      handler = callback;
    },
  };

  async function respond(request, signal) {
    const { method } = request;
    const url = address(request.url);
    const body = await request.clone().text();
    signal.throwIfAborted();
    calls.push({
      url,
      method,
      headers: Object.fromEntries(request.headers),
      body,
      signal,
    });
    const index = queue.findIndex(
      (item) =>
        (!item.url || item.url === url) &&
        (!item.method || item.method.toUpperCase() === method),
    );
    if (index < 0) {
      if (handler) return wait(handler(request), signal);
      throw new Error(`No HTTP fixture response queued for ${method} ${url}`);
    }
    const [response] = queue.splice(index, 1);
    if (response.wait) await wait(response.wait, signal);
    if (response.cors === false) throw new TypeError("Failed to fetch");
    const headers = new Headers(response.headers);
    const content = encode(response.body, headers);
    return new Response(content, { status: response.status, headers });
  }

  // Follows redirects as a browser does, which shows only the last address.
  fixtures.set(fixture, async (input, init) => {
    let request = new Request(input, init);
    const { redirect, signal } = request;
    for (let count = 0; ; count++) {
      const body =
        request.method === "GET" || request.method === "HEAD"
          ? undefined
          : await request.clone().arrayBuffer();
      const response = await respond(request, signal);
      const location =
        redirects.has(response.status) && response.headers.get("location");
      if (!location || redirect === "manual") {
        return count
          ? Object.defineProperties(response, {
              url: { value: address(request.url) },
              redirected: { value: true },
            })
          : response;
      }
      if (redirect === "error" || count === 20) {
        throw new TypeError("Failed to fetch");
      }
      const url = new URL(location, request.url);
      const headers = new Headers(request.headers);
      const asGet =
        body &&
        (response.status === 303 ||
          (response.status < 303 && request.method === "POST"));
      if (asGet) headers.delete("content-type");
      if (url.origin !== new URL(request.url).origin) {
        headers.delete("authorization");
      }
      request = new Request(url, {
        method: asGet ? "GET" : request.method,
        body: asGet ? undefined : body,
        headers,
        redirect,
        signal,
      });
    }
  });
  return fixture;
}

/** What the host's fetch() does with a plugin's request. */
export function bindHTTP(fixture, online) {
  const send = fixture && fixtures.get(fixture);
  if (fixture && !send)
    throw new Error("Use createHTTP() for the HTTP fixture");
  return async (input, init) => {
    if (!online()) throw new TypeError("Failed to fetch");
    // A test must not reach a real service by accident.
    if (!send) throw new Error("Pass http: createHTTP() to createWorkspace");
    return send(input, init);
  };
}
