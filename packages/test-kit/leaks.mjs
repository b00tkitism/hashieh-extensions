const kept = (context) => {
  const { resources, stalled } = context.diagnostics.snapshot();
  const own = Object.entries(resources).filter(
    // The host keeps these until the plugin stops.
    ([kind]) => !kind.startsWith("host:"),
  );
  return new Map([...own, ["stalled task", stalled]]);
};

function growth(before, after) {
  return [...after]
    .map(([kind, count]) => [kind, count - (before.get(kind) ?? 0)])
    .filter(([, count]) => count > 0);
}

export async function expectNoLeaks(context, action, { cycles = 10 } = {}) {
  // The first time can set up things that later ones reuse.
  await action();
  const before = kept(context);
  for (let i = 0; i < cycles; i++) {
    await action();
  }
  // Cancelled work may need a moment to stop.
  const deadline = Date.now() + 1000;
  let left = growth(before, kept(context));
  while (left.length && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 20));
    left = growth(before, kept(context));
  }
  if (left.length) {
    const list = left.map(([kind, count]) => `${kind} +${count}`).join(", ");
    throw Error(`Not released after ${cycles} more times: ${list}`);
  }
}
