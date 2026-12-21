export const diagnostics = { measure: async (_, run) => run() };
export async function* scan(
  ws,
  { ids, textRuns = false, signal, concurrency = 4 },
) {
  for (let start = 0; start < ids.length; start += concurrency) {
    signal.throwIfAborted();
    const batch = ids.slice(start, start + concurrency);
    const results = await Promise.all(
      batch.map(async (id) => {
        const blocks = await this.readBlocks(
          ws,
          id,
          undefined,
          textRuns ? { textRuns } : undefined,
        );
        return blocks
          ? { id, status: "ready", blocks }
          : { id, status: "missing" };
      }),
    );
    for (const result of results) {
      signal.throwIfAborted();
      yield result;
    }
  }
}
