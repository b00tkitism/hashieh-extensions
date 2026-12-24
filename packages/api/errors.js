// The host throws its own copies of these classes, and every plugin bundles
// another. Compare the documented name and code, so instanceof works across
// them. A subclass keeps the usual prototype check.
const ownInstance = Function.prototype[Symbol.hasInstance];
const matches = (value, names) =>
  value instanceof Error &&
  names.includes(value.name) &&
  typeof value.code === "string";

export class PluginError extends Error {
  static [Symbol.hasInstance](value) {
    return (
      ownInstance.call(this, value) ||
      (this === PluginError && matches(value, ["PluginError", "AIError"]))
    );
  }
  name = "PluginError";
  constructor(code, message, { retryAfterMs, provider, cause } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.code = code;
    this.retryAfterMs = retryAfterMs;
    this.provider = provider;
  }
}

export class AIError extends PluginError {
  static [Symbol.hasInstance](value) {
    return (
      ownInstance.call(this, value) ||
      (this === AIError && matches(value, ["AIError"]))
    );
  }
  name = "AIError";
}
