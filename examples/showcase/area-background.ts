import { show, wait, type Area } from "./common";

export const background: Area = {
  id: "background",
  title: "Background work",
  demos: [
    {
      id: "background.tasks",
      title: "Long jobs that stay polite",
      sentence:
        "A plugin can run long jobs, on a schedule or one at a time, without freezing the app.",
      covers: [
        "PluginContext.tasks",
        "Tasks.run",
        "Tasks.every",
        "Tasks.exclusive",
        "TaskControl.yield",
        "TaskControl.shouldYield",
        "TaskControl.progress",
      ],
      async run({ ctx, keep, signal }) {
        let steps = 0;
        await ctx.tasks.run(
          "count",
          async (_stop, task) => {
            for (let i = 0; i < 5; i++) {
              task.progress(i + 1, 5);
              if (task.shouldYield()) {
                steps++;
              }
              await task.yield();
            }
          },
          { signal, priority: "user", timeoutMs: 5000 },
        );
        let ticks = 0;
        keep(
          ctx.tasks.every("tick", { minutes: 30, runOnStart: true }, () => {
            ticks++;
          }),
        );
        const only = await ctx.tasks.exclusive("one", () => "done alone", {
          scope: "account",
        });
        await wait(300);
        return `Counted to 5 (${steps} pauses), a timer ran ${ticks} time and a locked job was ${only}.`;
      },
    },
    {
      id: "background.worker",
      title: "Heavy work on the side",
      sentence:
        "A plugin can do heavy sums in a separate thread so the app stays quick.",
      covers: [
        "Workers.createWorker",
        "PluginWorker.call",
        "PluginWorker.dispose",
        "WorkerCallOptions.signal",
        "WorkerCallOptions.transfer",
        "WorkerCallOptions.timeoutMs",
        "WorkerCallOptions.onProgress",
        "function serveWorker",
      ],
      async run({ ctx, keep, signal }) {
        const worker = keep(ctx.createWorker("dist/worker.js"));
        let steps = 0;
        const answer = await worker.call<ArrayBuffer>("add", [[1, 2, 3, 4]], {
          signal,
          transfer: [],
          timeoutMs: 10000,
          onProgress: () => steps++,
        });
        const total = new DataView(answer).getFloat64(0);
        worker.dispose();
        return `The other thread added the numbers: ${total}, after ${steps} steps.`;
      },
    },
    {
      id: "background.diagnostics",
      title: "Measure itself",
      sentence:
        "A plugin can time its own work and report how much it is holding on to.",
      covers: [
        "PluginContext.diagnostics",
        "Diagnostics.measure",
        "Diagnostics.measureSync",
        "Diagnostics.start",
        "Diagnostics.snapshot",
      ],
      async run({ ctx }) {
        const done = ctx.diagnostics.start("showcase.manual");
        ctx.diagnostics.measureSync("showcase.sync", () => 1 + 1);
        await ctx.diagnostics.measure("showcase.async", () => wait(20));
        done();
        const now = ctx.diagnostics.snapshot();
        return `Running ${now.running}, holding ${show(now.resources)}, ${now.timings.length} timings.`;
      },
    },
  ],
};
