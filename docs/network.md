# Network and permissions

`ctx.net` makes requests and opens sockets. [net.d.ts](../packages/api/types/net.d.ts) and [permissions.d.ts](../packages/api/types/permissions.d.ts) have the exact rules, [credentials.md](credentials.md) covers tokens and sign-in, and [examples/tasks-sync](../examples/tasks-sync) is a complete client for a small REST service: token entry, polling, busy servers, edits made offline and conflicts.

## Name your servers

```json
"capabilities": ["net", "storage"],
"hosts": ["api.example.org"]
```

List each destination in the manifest for review before deployment. An unlisted server fails with `missing_capability` unless a wildcard permits a separate request. If people enter the address of their own server, add `"*"`. The host then asks about each server once, and `ctx.permissions.has("net:nas.local:8443")` tells whether it may be used. After refusal, requests and sockets fail with `permission_denied` without prompting again. Users can change their answer in [Review access](publishing.md#review-access). You can also offer a button that calls `ctx.permissions.request`. If `net` itself is off, restore that grant first. A deployment update cannot silently override an explicit refusal.

Plugins run with the rights of the app. These checks tell people what a plugin does and stop mistakes, but they cannot hold back a plugin that wants to go around them.

## Where requests travel

| `ctx.net.mode` | Clients              | What a service must do                                         |
| -------------- | -------------------- | -------------------------------------------------------------- |
| `native`       | Desktop, Android     | Nothing. The app sends the request, without an `Origin` header |
| `browser`      | Web, mobile web, iOS | Allow the origin of the app (CORS)                             |

Every AFFiNE server has an origin of its own, so a service cannot list them all. An API that uses tokens instead of cookies can answer with `Access-Control-Allow-Origin: *`. It must also answer the `OPTIONS` request, allow your headers with `Access-Control-Allow-Headers`, and name headers that you read, such as `Retry-After`, in `Access-Control-Expose-Headers`. If the service does none of this, offer the feature only where it works, or run a relay:

```ts
if (ctx.net.mode === "browser") showRelaySetting();
```

A browser does not say why a request failed. Both a service that is down and a missing CORS header give `unavailable`.

Read the body of every response, or drop it with `response.body?.cancel()`, also when you need only the status. An unread one keeps its connection. The desktop and Android apps close a response that stays unread for 5 minutes. Of large ones they keep at most 32 unread for longer than 10 seconds, for all plugins and tabs together, and close the oldest. Reading a closed one fails with `unavailable`. In a browser, unread responses can hold up your next request to that server.

You can send many requests at once. A browser has at most six open at a time to a server without HTTP/2, and the Android app 64 to any server. The others wait, also for long polls of other plugins, and a timeout that you set runs meanwhile.

AFFiNE's cookies and tokens are never sent, and the apps keep no cookies of other services.

## Fetch again without harm

`ctx.tasks.every` runs work in one window, also soon after the app opens, and waits longer after each failure. Ask only for what changed: most services have a cursor, an `updated_since` parameter or an `ETag`. Save the cursor after the data that came with it.

The run's signal aborts when the workspace closes. Pass it to every request, and throw when it aborts: the run is then due again. A run that returns counts as done.

If a service answers 429 or 503, pass its `Retry-After` on. The schedule does not run again earlier:

```ts
import { PluginError } from "@hashieh-ext/api";

const seconds = Number(response.headers.get("retry-after")) || 60;
throw new PluginError("busy", "The service is busy", {
  retryAfterMs: seconds * 1000,
});
```

`Retry-After` can also be a date, as [the example](../examples/tasks-sync/sync.ts) shows.

## Send each change once

A request can succeed while its answer is lost, for example on a train. Save a change before you send it, with a random key, and send the same key on every attempt:

```ts
const change = { key: crypto.randomUUID(), done, base: task.version };
ctx.storage.device.set(`change:${id}`, change);
// Send this, and after a failure send the same again.
await ctx.net.fetch(url, {
  method: "PATCH",
  headers: { "idempotency-key": change.key, "if-match": String(change.base) },
  body: JSON.stringify({ done: change.done }),
});
```

If the user changes the same thing again before you have the answer, keep the edit that was sent and its key. Send it once more, and then the newer one. An edit with a new key in its place looks like a conflict with someone else, because the service may have saved the first.

The service must remember keys for a while and repeat its first answer. Without such support, read the state first and compare. `if-match` finds changes by someone else: on 412, keep both versions and let the user choose.

One edit that the service refuses must not hold up the rest. On 404 the thing is gone, so drop the edit. On another 4xx status, set it aside and let the user try again or discard it. After a 5xx status, send the others and try that one next time.

Put the work in `ctx.tasks.exclusive`, so that a schedule, a command and other tabs do not send it at the same time. Other devices have their own schedule and their own changes.

Entering or removing a token needs the same lock. Abort the sync that is running, wait for the lock, and only then delete what you stored, or a late answer writes it back. A new token can belong to someone else: ask the service whose it is before you send stored edits or use a stored cursor.

## Sockets

```ts
import { PluginError, type PluginContext } from "@hashieh-ext/api";

async function listen(ctx: PluginContext, url: string) {
  for (let failures = 0; !ctx.signal.aborted; failures++) {
    try {
      const socket = await ctx.net.connect(url);
      failures = 0;
      socket.addEventListener("message", ({ data }) => receive(data));
      await new Promise((resolve) => socket.addEventListener("close", resolve));
    } catch (error) {
      ctx.log.warn(error);
      // The user said no. Call listen again from permissions.onDidChange.
      if (error instanceof PluginError && error.code === "permission_denied")
        return;
    }
    const wait = Math.min(60_000, 1000 * 2 ** failures) * (0.5 + Math.random());
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}
```

A socket belongs to one window, so every tab opens its own. It ends when the plugin stops, and phones end it in the background. Messages sent meanwhile are lost: after connecting, ask the service for what you missed, as with polling. Browsers cannot set headers on a socket. Send the token as the first message, or use a one-time ticket in the address.

## Webhooks

A plugin has no address that a service could call, and it runs only while the app is open. A webhook needs a small server of yours between them:

1. The service calls your relay. The relay checks the signature over the raw body before it reads it, compares it in constant time and rejects old timestamps. The secret stays on the relay, never in the plugin.
2. The relay saves the event with a number that only grows. It uses the event's ID as a unique key, because services deliver events more than once, and answers 2xx at once.
3. The plugin asks for `GET /events?after=<cursor>` from a schedule, or connects a socket that only says "there is something new". It saves the cursor after it has applied the events.

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verify(rawBody, timestamp, signature, secret) {
  if (!(Math.abs(Date.now() / 1000 - Number(timestamp)) < 300)) return false;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest();
  const received = Buffer.from(String(signature), "hex");
  return (
    received.length === expected.length && timingSafeEqual(received, expected)
  );
}
```

The header names and the signed text differ by service, so follow its documentation. Give each user of the relay a token of their own and return only their events. Applying an event twice must do no harm: another device of the same person reads it too. When only one device may act, let the relay hand out each event once.

## Test it

The test kit answers requests without a network, and can imitate a missing CORS header, a slow service and a lost connection. See [createHTTP](../packages/test-kit/README.md#services). [kit-tasks.mjs](../test/integration/kit-tasks.mjs) runs the example against a real server.
