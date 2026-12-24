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
  const sizes = new WeakMap();
  // What the databases hold, so that a rolled back transaction, a deleted
  // range, a dropped collection or a deleted database count no more.
  device.databaseSize = () => {
    let size = 0;
    for (const database of factory._databases.values())
      for (const store of database.rawObjectStores.values())
        for (const record of store.records.values()) {
          let bytes = sizes.get(record);
          if (bytes === undefined) {
            sizes.set(record, (bytes = sizeOf(record.value)));
          }
          size += bytes;
        }
    return size;
  };
  const refusal = (code) =>
    code === "quota"
      ? quotaError()
      : new DOMException(`Test failure: ${code}`, "UnknownError");
  // Every write of a request, also of a cursor, ends here when it runs.
  const guardStore = (store) => {
    if (store.guarded) return;
    store.guarded = true;
    const write = store.storeRecord;
    store.storeRecord = function (record, noOverwrite, log) {
      // A rollback writes back what was there, without a log of its own.
      if (!log) return write.call(this, record, noOverwrite);
      if (device.faults.write) throw refusal(device.faults.write);
      const before = log.length;
      const key = write.call(this, record, noOverwrite, log);
      if (!device.fits(0)) {
        // Now, as a browser never keeps it, whatever handles the error.
        for (const undo of log.slice(before).reverse()) undo();
        throw refusal("quota");
      }
      return key;
    };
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
        guardStore(store._rawObjectStore);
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
