import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// Compile the public consumer as one browser module, just like the CLI.
// Device tests can supply the build tool from a separate test checkout.
export async function buildConsumer(
  builder = createRequire(new URL("../../packages/cli/package.json", import.meta.url))("esbuild"),
) {
  const { outputFiles } = await builder.build({
    entryPoints: [fileURLToPath(new URL("./capability-consumer.ts",import.meta.url))],
    define: {
      __RECORD_REVIEW_FOLLOWUP_FIXTURE__: String(process.argv.includes("--record-review-followup") || process.argv.includes("--record-review-followup-only")),
      __RECORD_SCOPE_FOLLOWUP_FIXTURE__: String(process.argv.includes("--record-scope-followup") || process.argv.includes("--record-scope-followup-only")),
      __RECORD_EXPRESSIONS_FIXTURE__: String(process.argv.includes("--record-expressions") || process.argv.includes("--record-expressions-only")),
      __RECORD_CUSTOM_FIELDS__: String(process.argv.includes("--record-custom-fields")),
      __RECORD_UPGRADE_FIXTURE__: String(process.argv.includes("--record-migrations")),
      __RECORD_UPGRADE_VERSION__: process.argv.includes("--record-migrations-upgrade") ? "2" : "1",
    },
    write: false,
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    legalComments: "none",
  });
  return outputFiles[0].text;
}
