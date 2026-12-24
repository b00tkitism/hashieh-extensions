// The limits of the host, so that a plugin can stay within them. The test
// ai-limits.test.mjs compares them with the host of the checkout.
const all = (values) => {
  for (const value of Object.values(values)) {
    if (typeof value === "object") all(value);
  }
  return Object.freeze(values);
};

export const aiLimits = all({
  request: {
    contextItems: 16,
    contextLabelChars: 200,
    inputChars: 32_768,
    maxInputChars: 262_144,
    outputChars: { default: 8192, max: 32_768 },
    timeoutMs: { default: 30_000, max: 60_000 },
    maxDurationMs: { default: 120_000, max: 300_000 },
    runningPerPlugin: 2,
    running: 4,
  },
  tool: {
    perPlugin: 16,
    registered: 64,
    runningPerPlugin: 2,
    running: 4,
    descriptionChars: 400,
    inputBytes: 16_384,
    outputBytes: 65_536,
    timeoutMs: 10_000,
  },
  schema: {
    bytes: 16_384,
    nodes: 128,
    depth: 8,
    stringChars: 16_384,
    arrayItems: 100,
  },
  proposal: {
    summaryChars: 400,
    documents: 8,
    operations: 32,
    planBytes: 65_536,
    waitMs: 300_000,
  },
  review: {
    summaryChars: 400,
    documents: 50,
    operations: 500,
    planBytes: 524_288,
    waitMs: 300_000,
  },
});
