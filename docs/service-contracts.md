# Call a service from another extension

A service runs in the same client. It can notify other extensions and return bounded data. Use a server operation for work that needs a transaction or must continue with the client closed.

## Declare and discover a method

Name the provider and a compatible package range in `dependencies` or `optionalDependencies`. A package version selects a build. A method can have a separate contract version. Check `ctx.env.supports("service-contracts")` on both sides. A package that relies on these checks should declare the feature in `requiredFeatures` using SDK 1.1.

The provider can register a pure method during activation.

```ts
if (ctx.env.supports("service-contracts")) {
  ctx.plugins.provide({
    total([values], caller) {
      caller.callSignal.throwIfAborted();
      if (!Array.isArray(values) || !values.every(v => typeof v === "number")) {
        throw new Error("Expected numbers");
      }
      return (values as number[]).reduce((a, b) => a + b, 0);
    },
  }, { version: "2.1.0" });
}
```

A consumer declaring `org.example.math` can use the method without opening a screen.

```ts
if (ctx.env.supports("service-contracts")) {
  const id = "org.example.math";
  const method = ctx.plugins.describe(id, "total");
  if (method) {
    const total = await ctx.plugins.invoke<number>(id, "total", [[4, 5]], {
      contract: "^2.0.0", timeoutMs: 500,
    });
    console.log(total);
  }
}
```

`describe` returns the contract version and the grants needed from the caller. Missing methods and inactive providers return `undefined`. Use `status` for availability and `activate` to start an approved, inactive dependency. A mismatch rejects with `version` before dispatch. A method without a separate version uses the provider package version. [Publish declarations](command-line.md#depend-on-another-plugin) for static checking.

## Authority and lifetime

- The provider needs its own grants. The caller must also hold the provider's shared capabilities, including optional declarations. This prevents a revocation from making a cached response available to more callers. A provider can register its own AI tools and maintain its own private storage without giving a caller either handle. Add `requires` to a registration to insist on a private permission on both sides. The list can only add checks. An unrelated caller grant does not authorize an operation.
- The host checks access before dispatch, on delivery and before returning a result. It rejects a shared write from a read-only workspace. A provider declaring network, scoped-note, cross-workspace or managed-connection authority cannot be called through this boundary. Those grants require an independent destination or resource decision. Keep private credentials outside results and events.
- The provider gets the host-supplied caller ID, package version, lifetime signal and call signal. Stop pending work when the call signal aborts. A client timeout cannot undo a write already committed. Check every resource on the server and use a receipt for retryable writes. In-page code is trusted. The host cannot stop a synchronous loop or separate work that code independently schedules.
- A grant loss, change of account or change of workspace ends affected calls. The provider may reject with its own exception. The caller gets `provider_failed` and the provider ID. Never retry a write solely because a provider failed or timed out. Use an explicit data result for a recoverable domain error.
- Registering or withdrawing a contract also closes pending calls and required-export listeners for that method. This includes earlier exports that the new registration replaces. Recheck `describe` before using the replacement. Unrelated methods stay live.
- `plugins.on` returns a disposable. An event reaches currently authorized subscribers only. A matching provider may restart. Release the subscription when leaving the screen. The host retains no event history. Registered method groups also return a disposable. Disposing withdraws their methods and closes outstanding calls.

## Data limits and upgrade notes

A method call accepts up to 64 MiB in each direction and times out after one minute by default. An event carries at most 1 MiB. Both limits include Blob bytes. Pass at most 100,000 values with 64 levels of nesting. Use a managed file reference for a larger transfer. Names contain 1 to 150 characters. An extension may offer 256 methods and hold 256 event subscriptions. One event has at most 256 listeners. Emit at most 1,024 events per turn and nest at most 16 deliveries.

Required dependencies now expose a revocable read-only view of their data and methods. Previously the provider returned a live object. Take a new snapshot when state changes, or subscribe using `onDid…(listener)` with a synchronous disposable. A listener receives copies. Use the public event API for new contracts. Property getters, mutable class instances, callback arguments to ordinary methods and exception objects do not cross the boundary. Cross-extension commands use the same permission checks and detached values. An uncopyable command result still becomes `undefined` because the command may have completed.
