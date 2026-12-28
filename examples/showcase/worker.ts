import { serveWorker } from "@hashieh-ext/api/worker";

serveWorker({
  async add([numbers]: [number[]], { progress, signal, transfer }) {
    let total = 0;
    for (const [i, n] of numbers.entries()) {
      signal.throwIfAborted();
      total += n;
      progress(i + 1);
    }
    const bytes = new ArrayBuffer(8);
    new DataView(bytes).setFloat64(0, total);
    transfer([bytes]);
    return bytes;
  },
});
