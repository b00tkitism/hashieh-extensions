import {
  type Delivery,
  type Disposable,
  type DocHandle,
  type DocumentSync,
  type PresenceSession,
  type PresenceUpdate,
  PluginError,
} from "@hashieh-ext/api";

export type CounterView = {
  count: number;
  /** "Ada, Riley (viewing)" */
  people: string;
  status: string;
  canWrite: boolean;
};

const prefix = "count:";
// Two devices that add at the same time write different keys, so both count.
// One shared number would keep only the last of them. A key that lasted longer
// than this page could be in use in two tabs.
const own = prefix + crypto.randomUUID();

/** One line for both: what became of our changes, and of the whole note. */
function describe(ours?: Delivery, note?: DocumentSync) {
  switch (ours?.status) {
    case "failed":
      return `Kept on this device: ${ours.error?.message ?? "not accepted"}`;
    case "saving":
      return "Saving…";
    case "offline":
      return `Offline, ${ours.pending} to send`;
    case "syncing":
      return "Sending…";
  }
  if (note?.removed) {
    return "No longer on the server";
  }
  if (note?.localErrorMessage || note?.syncErrorMessage) {
    return "The note does not sync";
  }
  return note?.synced ? "Up to date" : "Syncing the note…";
}

/** Everything but the DOM, so that tests can run it in the test kit. */
export function openCounter(
  doc: DocHandle,
  blockId: string,
  render: (view: CounterView) => void,
) {
  const records = doc.records(blockId);
  let ours: Delivery | undefined;
  let note: DocumentSync | undefined;
  let people = "";
  let session: PresenceSession | undefined;
  let closed = false;
  const watching: Disposable[] = [];

  function draw() {
    if (closed) {
      return;
    }
    try {
      // Anyone can write records, so take only what makes sense.
      const count = Object.entries(records.entries())
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => (Number.isSafeInteger(value) ? Number(value) : 0))
        .reduce((sum, value) => sum + value, 0);
      const { canWrite } = doc;
      render({ count, people, status: describe(ours, note), canWrite });
    } catch (error) {
      // The note was closed, or this account may no longer read it.
      if (!(error instanceof PluginError)) {
        throw error;
      }
      render({ count: 0, people: "", status: error.message, canWrite: false });
    }
  }

  function met({ peers, disconnected }: PresenceUpdate) {
    people = [
      ...peers.map(({ name, role, self }) =>
        self ? "You elsewhere" : role === "viewer" ? `${name} (viewing)` : name,
      ),
      ...disconnected.map(({ name }) => `${name} (connection lost)`),
    ].join(", ");
    draw();
  }

  function join() {
    const role = doc.canWrite ? "editor" : "viewer";
    const joined = doc.presence.join(blockId, met, { role });
    session = joined;
    joined.signal.addEventListener("abort", () => {
      // Someone who may no longer edit can still look on.
      if (
        !closed &&
        joined.signal.reason === "permission" &&
        role === "editor"
      ) {
        queueMicrotask(rejoin);
      }
    });
  }
  function rejoin() {
    if (closed) {
      return;
    }
    people = "";
    try {
      join();
    } catch (error) {
      // Not even that. `draw` says why.
      if (!(error instanceof PluginError)) {
        throw error;
      }
    }
    draw();
  }

  join();
  watching.push(
    doc.watchRecords(blockId, draw),
    doc.watchDelivery((state) => {
      ours = state;
      draw();
    }),
    doc.watchSync((state) => {
      note = state;
      draw();
    }),
    doc.onDidChangeWritable(() => {
      if (doc.canWrite && session?.active) {
        // Appear as an editor again. This replaces the viewer.
        rejoin();
      }
      draw();
    }),
  );
  draw();

  return {
    add() {
      doc.transact(() => records.set(own, Number(records.get(own) ?? 0) + 1));
    },
    /** For the panel to call when it closes. */
    dispose() {
      closed = true;
      session?.dispose();
      watching.forEach((item) => item.dispose());
    },
  };
}
