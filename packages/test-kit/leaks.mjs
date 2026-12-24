const settleMs = 2000;

const kept = (context) => {
  const { resources, tasks } = context.diagnostics.snapshot();
  const own = Object.entries(resources).filter(
    // The host keeps these until the plugin stops.
    ([kind]) => !kind.startsWith("host:"),
  );
  const held = new Map(own);
  // Whether queued, running or cancelled without stopping.
  for (const { name } of tasks) {
    const kind = `task:${name}`;
    held.set(kind, (held.get(kind) ?? 0) + 1);
  }
  return held;
};

function growth(before, after) {
  return [...after]
    .map(([kind, count]) => [kind, count - (before.get(kind) ?? 0)])
    .filter(([, count]) => count > 0);
}

export async function expectNoLeaks(plugin, action, { cycles = 10 } = {}) {
  // An editor or `editor.plugin(id)` stands for the context of its plugin,
  // which a restart replaces.
  const context = () => plugin.context ?? plugin;
  // The first time can set up things that later ones reuse.
  await action();
  const before = kept(context());
  for (let i = 0; i < cycles; i++) {
    await action();
  }
  // Tasks may need a moment to finish or to stop. Go on while some do.
  let left = growth(before, kept(context()));
  let least = Infinity;
  let deadline = 0;
  while (left.length) {
    const total = left.reduce((sum, [, count]) => sum + count, 0);
    if (total < least) {
      least = total;
      deadline = Date.now() + settleMs;
    } else if (Date.now() >= deadline) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
    left = growth(before, kept(context()));
  }
  if (left.length) {
    const list = left.map(([kind, count]) => `${kind} +${count}`).join(", ");
    throw Error(`Not released after ${cycles} more times: ${list}`);
  }
}
