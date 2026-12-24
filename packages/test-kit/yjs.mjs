// The one Yjs of the kit: for the host, the store, plugins and the tests that
// import it. The app repairs Undo in its Yjs with a patch, which npm does not
// install here.
import * as Y from "yjs";

const { prototype } = Y.UndoManager;

/** Undo and redo with the functions of the app, from its patched Yjs. */
export function useUndoOfApp({ UndoManager }) {
  prototype.undo = UndoManager.prototype.undo;
  prototype.redo = UndoManager.prototype.redo;
}

/**
 * The histories of two stores of one note keep the same list of what a
 * transaction deleted, and one that joins steps changes it for the other. The
 * app repairs this inside of Yjs. Here, give each its own, right before it
 * looks. Its constructor calls this method first.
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
