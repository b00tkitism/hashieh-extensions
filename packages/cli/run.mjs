// Runs before anything else on any Node version, so keep the syntax old and
// load the command itself only after the check.
import { readFileSync } from "node:fs";

const { engines, version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);

function isSupported() {
  const wanted = engines.node.replace(">=", "").split(".").map(Number);
  const found = process.versions.node.split(".").map(Number);
  const index = wanted.findIndex((part, i) => part !== found[i]);
  return index < 0 || found[index] > wanted[index];
}

/**
 * Run a command and print a failure as a short message, or with its stack
 * for --verbose. `load` returns a function that takes the other arguments.
 */
export async function run(name, usage, load) {
  const args = process.argv.slice(2);
  const take = (...flags) => {
    const before = args.length;
    for (const flag of flags) {
      while (args.includes(flag)) {
        args.splice(args.indexOf(flag), 1);
      }
    }
    return args.length < before;
  };
  const verbose = take("--verbose");
  if (take("--help", "-h")) {
    console.log(usage);
    return;
  }
  if (take("--version")) {
    console.log(version);
    return;
  }
  if (!isSupported()) {
    console.error(
      `${name}: Node ${engines.node.replace(">=", "")} or newer is required; this is ${process.versions.node}`,
    );
    process.exitCode = 1;
    return;
  }
  try {
    const command = await load();
    await command(args);
  } catch (error) {
    console.error(`${name}: ${verbose ? error.stack : error.message}`);
    process.exitCode = 1;
  }
}
