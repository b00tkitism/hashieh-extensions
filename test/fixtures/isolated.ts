import type {
  IsolatedManifest,
  IsolatedProgram,
  IsolatedCommand,
  IsolatedStep,
  IsolatedInput,
  IsolatedScalar,
  PluginContext,
  WorkspaceInfo,
} from "@hashieh-ext/api";

const command = "org.example.isolated-test.count";
export const isolatedManifest: IsolatedManifest = {
  id: "org.example.isolated-test",
  name: "Isolated test · آزمون",
  version: "1.0.0",
  tier: "isolated",
  sdkVersion: "1.1.0",
  main: "dist/program.json",
  requiredFeatures: ["isolated-execution"],
  platforms: ["web", "desktop", "mobile"],
  capabilities: ["storage"],
  contributes: {
    commands: [{ id: command, title: "Check local value · شمارش" }],
  },
};

const initial: IsolatedScalar = 0;
const increment: IsolatedInput = { from: "next" };
const steps: IsolatedStep[] = [
  { op: "platform", as: "client" },
  { op: "feature", name: "capability-compatibility", as: "available" },
  { op: "read", as: "prior", key: "counter", fallback: initial },
  { op: "add", as: "next", left: { from: "prior" }, right: 1 },
  {
    op: "choose",
    as: "status",
    when: { from: "available" },
    yes: "Ready",
    no: "Unavailable",
  },
  {
    op: "text",
    as: "output",
    parts: [
      { from: "status" },
      " · ",
      { from: "client" },
      " · شمارش ",
      increment,
    ],
  },
];
const count: IsolatedCommand = {
  id: command,
  steps,
  result: { from: "output" },
  save: { key: "counter", value: increment },
};
export const isolatedProgram: IsolatedProgram = {
  version: 1,
  commands: [count],
};

export function isolatedFixture(
  ctx: PluginContext,
  workspace: () => WorkspaceInfo,
) {
  let completed: Promise<string> | undefined;
  return {
    isolatedStatus: () => ({
      id: isolatedManifest.id,
      registered: ctx.commands.has(command),
      owner: ctx.plugin.id,
      workspace: workspace().id,
      platform: ctx.env.platform,
      supported:
        ctx.env.supports("isolated-execution") &&
        ctx.env.compatibility(["isolated-execution"]).supported,
    }),
    startIsolated(withArgument = false) {
      completed = ctx.commands
        .execute(command, ...(withArgument ? ["not allowed"] : []))
        .then(
          (result) => (result === undefined ? "done" : "unexpected-disclosure"),
          (error) => error.code ?? "error",
        );
    },
    isolatedResult: () => completed,
  };
}
