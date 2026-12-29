// The same bounded language as the host. A publisher checks the bytes it
// will actually package. The host checks them again after verification.
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const maxProgramBytes = 32 * 1024;
const key = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
const scalar = z.union([
  z
    .string()
    .max(512)
    .refine(
      (value) => !/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value),
    ),
  z.number().int().safe(),
  z.boolean(),
]);
const input = z.union([scalar, z.object({ from: key }).strict()]);
const step = z.discriminatedUnion("op", [
  z.object({ op: z.literal("platform"), as: key }).strict(),
  z
    .object({
      op: z.literal("feature"),
      as: key,
      name: z
        .string()
        .max(64)
        .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/),
    })
    .strict(),
  z.object({ op: z.literal("read"), as: key, key, fallback: scalar }).strict(),
  z
    .object({ op: z.literal("add"), as: key, left: input, right: input })
    .strict(),
  z
    .object({
      op: z.literal("text"),
      as: key,
      parts: z.array(input).min(1).max(16),
    })
    .strict(),
  z
    .object({
      op: z.literal("choose"),
      as: key,
      when: input,
      yes: input,
      no: input,
    })
    .strict(),
]);
const command = z
  .object({
    id: z.string().min(1).max(200),
    steps: z.array(step).min(1).max(16),
    result: input,
    save: z.object({ key, value: input }).strict().optional(),
  })
  .strict();
const program = z
  .object({ version: z.literal(1), commands: z.array(command).min(1).max(16) })
  .strict();

export function validateIsolatedProgram(manifest, bytes) {
  if (!bytes || bytes.byteLength > maxProgramBytes)
    throw new Error("Missing or oversized isolated program");
  let raw;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("Expected UTF-8 JSON for the isolated program");
  }
  const parsed = program.safeParse(raw);
  if (!parsed.success)
    throw new Error(
      "Invalid isolated program at " + parsed.error.issues[0].path.join("."),
    );
  const ids = new Set(
    manifest.contributes.commands.map((command) => command.id),
  );
  let reads = false;
  for (const item of parsed.data.commands) {
    if (!ids.delete(item.id))
      throw new Error("Unexpected or duplicate isolated command " + item.id);
    const seen = new Set();
    const keys = new Set();
    const check = (input) => {
      if (typeof input === "object" && !seen.has(input.from))
        throw new Error("Unknown isolated input " + input.from);
    };
    for (const instruction of item.steps) {
      if (seen.has(instruction.as))
        throw new Error("Duplicate isolated value " + instruction.as);
      switch (instruction.op) {
        case "read":
          keys.add(instruction.key);
          reads = true;
          break;
        case "add":
          check(instruction.left);
          check(instruction.right);
          break;
        case "text":
          instruction.parts.forEach(check);
          break;
        case "choose":
          check(instruction.when);
          check(instruction.yes);
          check(instruction.no);
          break;
      }
      seen.add(instruction.as);
    }
    check(item.result);
    if (item.save) {
      if (!keys.has(item.save.key))
        throw new Error("Read the same isolated key before a proposed write");
      check(item.save.value);
    }
  }
  if (ids.size) throw new Error("Missing isolated command " + [...ids][0]);
  if (reads !== !!manifest.capabilities?.includes("storage"))
    throw new Error("Request storage exactly when using isolated reads");
}

export function isolatedSource(dir, manifest) {
  for (const name of [
    "renderer.ts",
    "renderer.tsx",
    "worker.ts",
    "workers",
    "style.css",
    "assets",
    "exports.d.ts",
    "THIRD-PARTY.txt",
  ]) {
    if (existsSync(join(dir, name)))
      throw new Error("Unexpected file in isolated source: " + name);
  }
  const file = join(dir, "program.json");
  const info = lstatSync(file);
  if (!info.isFile() || info.size > maxProgramBytes)
    throw new Error("Expected a small program.json");
  const bytes = readFileSync(file);
  validateIsolatedProgram(manifest, bytes);
  return { file, bytes };
}

export function checkIsolatedPackage(manifest, files) {
  if (manifest.tier !== "isolated") {
    if (files.has("dist/program.json"))
      throw new Error("In-page package contains reserved isolated program");
    return;
  }
  if (
    files.size !== 2 ||
    !files.has("affine-plugin.json") ||
    !files.has("dist/program.json")
  )
    throw new Error(
      "Isolated packages contain exactly the manifest and program",
    );
  validateIsolatedProgram(manifest, files.get("dist/program.json"));
}
