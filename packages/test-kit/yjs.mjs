// The one Yjs of the kit: for the host, the store, plugins and the tests that
// import it. The app repairs two defects of Undo in its Yjs with a patch, which
// npm does not install here. So this repairs them from outside.
import * as Y from "yjs";

/**
 * Undo restores a deleted object as a copy. If something else then deletes that
 * copy, Yjs may free it, and a later Undo that looks for it fails halfway. The
 * app stops where a copy is gone. Here, forget such copies before.
 */
function forgetFreedCopies({ clients }) {
  for (const structs of clients.values()) {
    for (const item of structs) {
      if (!item.redone) continue;
      const { client, clock } = item.redone;
      const all = clients.get(client);
      const copy = all[Y.findIndexSS(all, clock)];
      const isEmpty =
        item.content instanceof Y.ContentType &&
        copy.content instanceof Y.ContentDeleted;
      if (isEmpty || !(copy instanceof Y.Item)) item.redone = null;
    }
  }
}

const { prototype } = Y.UndoManager;
for (const name of ["undo", "redo"]) {
  const run = prototype[name];
  prototype[name] = function () {
    forgetFreedCopies(this.doc.store);
    return run.call(this);
  };
}

/**
 * The histories of two stores of one note keep the same list of what a
 * transaction deleted, and one that joins steps changes it for the other. Give
 * each its own, right before it looks. Its constructor calls this method first.
 */
function ownDeletions(transaction) {
  const own = Y.createDeleteSet();
  for (const [client, items] of transaction.deleteSet.clients) {
    own.clients.set(client, items.map((item) => ({ ...item })));
  }
  transaction.deleteSet = own;
}
const { addToScope } = prototype;
prototype.addToScope = function (types) {
  if (!this.scope.length) this.doc.on("afterTransaction", (tr) => ownDeletions(tr));
  return addToScope.call(this, types);
};

export { Y };
