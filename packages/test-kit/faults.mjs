// The failures that storage can show, and the browser's quota on the local
// databases of plugins.

export const quotaError = () =>
  new DOMException("The test storage is full", "QuotaExceededError");

const names = {
  quota: "QuotaExceededError",
  permission_denied: "DOC_ACTION_DENIED",
  limit: "DOC_UPDATE_TOO_LARGE",
  unavailable: "Error",
};
export const errorName = (code) => names[code];

export const failure = (code) =>
  code === "quota"
    ? quotaError()
    : Object.assign(new Error(`Test failure: ${code}`), {
        name: names[code] ?? "Error",
      });

/** Roughly what a browser stores for a value. */
export function sizeOf(value, seen = new Set()) {
  if (typeof value === "string") return value.length * 2;
  if (typeof value !== "object" || value === null) return 8;
  if (value instanceof Blob) return value.size;
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer)
    return value.byteLength;
  if (seen.has(value)) return 0;
  seen.add(value);
  let size = 0;
  const entries = value instanceof Map ? value : Object.entries(value);
  for (const [key, item] of entries)
    size += sizeOf(key, seen) + sizeOf(item, seen);
  if (value instanceof Set)
    for (const item of value) size += sizeOf(item, seen);
  return size;
}

/**
 * Lets every write to this IndexedDB fail like a full disk once it does not
 * fit, and like a broken one while `device.faults.write` is set.
 */
export function guardDatabases(factory, device) {
  const used = new Map();
  device.databaseSize = () => {
    let size = 0;
    for (const value of used.values()) size += value;
    return size;
  };
  const guardStore = (transaction, store) => {
    for (const method of ["put", "add"]) {
      const write = store[method];
      store[method] = function (value, key) {
        const request = write.apply(
          this,
          arguments.length > 1 ? [value, key] : [value],
        );
        const place = `${transaction.db.name}/${this.name}/${String(key ?? value?.key ?? value?.id)}`;
        const size = sizeOf(value);
        const code =
          device.faults.write ??
          (device.fits(size - (used.get(place) ?? 0)) ? undefined : "quota");
        if (code) {
          transaction._abort(
            code === "quota" ? "QuotaExceededError" : "UnknownError",
          );
          transaction._state = "finished";
        } else {
          used.set(place, size);
        }
        return request;
      };
    }
    const remove = store.delete;
    store.delete = function (key) {
      const prefix = `${transaction.db.name}/${this.name}/`;
      used.delete(prefix + String(key));
      return remove.call(this, key);
    };
    return store;
  };
  const guard = (database) => {
    if (database.guarded) return;
    database.guarded = true;
    const begin = database.transaction;
    database.transaction = function (...args) {
      const transaction = begin.apply(this, args);
      const open = transaction.objectStore;
      transaction.objectStore = function (name) {
        const store = open.call(this, name);
        if (!store.guarded) {
          store.guarded = true;
          guardStore(transaction, store);
        }
        return store;
      };
      return transaction;
    };
  };
  const open = factory.open;
  factory.open = function (...args) {
    const request = open.apply(this, args);
    request.addEventListener("success", () => guard(request.result));
    return request;
  };
  return factory;
}
