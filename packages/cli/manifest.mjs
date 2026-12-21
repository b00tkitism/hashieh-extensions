import semver from "semver";
import { z } from "zod";

export const releases = ["1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0", "1.0.0"];

// Match the host's manifest contract without importing an AFFiNE checkout.
// Validate the parsed input but keep the author's original bytes for the ZIP.
const identifier = z
  .string()
  .max(160)
  .regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/);
export function validId(id) {
  return (
    id !== "index.json" &&
    id !== "revision.json" &&
    identifier.safeParse(id).success
  );
}

export const packagePath = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/;
const name = z.string().min(1).max(200);
const token = z.string().regex(/^[\w.-]+$/);
const range = z
  .string()
  .min(1)
  .refine((value) => !!semver.validRange(value), "Invalid version range");
const icon = z
  .string()
  .max(2048)
  .regex(/^[Mm][MmLlHhVvCcSsQqTtAaZz\d.,\s+-]*$/, "Expected SVG path data");
const surfaces = z
  .array(z.enum(["toolbar", "more", "slash", "mobile"]))
  .nonempty()
  .refine(
    (items) =>
      new Set(items).size === items.length &&
      !(items.includes("toolbar") && items.includes("more")),
    "Duplicate editor placement",
  );
const command = z.object({
  id: token,
  title: name,
  keybinding: name.optional(),
  icon: icon.optional(),
  editor: z
    .object({
      surfaces,
      title: name.optional(),
      aliases: z.array(name).optional(),
      flavours: z.array(name).nonempty().optional(),
      selection: z.enum(["text", "caret", "block"]).optional(),
      write: z.boolean().optional(),
    })
    .optional(),
});
const slot = z.object({ id: token, title: name, slot: token });
const uniqueIds = (items) =>
  new Set(items.map((item) => item.id)).size === items.length;
const settings = z.object({
  $ref: z
    .string()
    .transform((path) => path.replace(/^\.\//, ""))
    .pipe(z.string().regex(packagePath)),
});
const schema = z.object({
  id: z.string().refine(validId, "Invalid or reserved plugin ID"),
  name,
  description: z.string().max(400).optional(),
  changelog: z.string().max(2000).optional(),
  icon: icon.optional(),
  version: z
    .string()
    .refine((value) => !!semver.valid(value), "Invalid version"),
  apiVersion: range,
  engines: z.object({ affine: range }).optional(),
  tier: z.enum(["stable", "internals"]),
  main: z.literal("dist/renderer.js"),
  node: z.literal("dist/node.js").optional(),
  activation: z
    .array(
      z
        .string()
        .regex(/^on(Startup|Workspace|Doc|(?:Command|Block|Slot):[\w.:-]+)$/),
    )
    .optional(),
  dependencies: z.record(identifier, range).optional(),
  optionalDependencies: z.record(identifier, range).optional(),
  capabilities: z
    .array(z.enum(["storage", "node", "workspace.write", "net"]))
    .default([]),
  platforms: z
    .array(z.enum(["desktop", "web", "mobile", "ios", "android"]))
    .nonempty(),
  contributes: z
    .object({
      commands: z
        .array(command)
        .refine(uniqueIds, "Duplicate command ID")
        .default([]),
      slots: z.array(slot).refine(uniqueIds, "Duplicate slot ID").optional(),
      settings: settings.optional(),
      blockFlavours: z.array(z.string().regex(/^[\w.-]+:[\w-]+$/)).default([]),
      inlineAttributes: z.array(z.string().regex(/^[\w.-]+$/)).default([]),
    })
    .default({}),
});

export function validateManifest(input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const { path, message } = result.error.issues[0];
    throw Error(`Invalid manifest at ${path.join(".") || "root"}: ${message}`);
  }
  const { id, tier, engines, node, capabilities, contributes } = result.data;
  for (const key of Object.keys(result.data.optionalDependencies ?? {})) {
    if (key === id || Object.hasOwn(result.data.dependencies ?? {}, key)) {
      throw Error(`Invalid optional dependency ${key}`);
    }
  }
  if (tier === "internals" && !engines) {
    throw Error("Invalid manifest: internals require engines.affine");
  }
  if (node && !capabilities.includes("node")) {
    throw Error("Invalid manifest: Node entry requires node capability");
  }
  for (const command of contributes.commands) {
    if (command.editor?.write && !capabilities.includes("workspace.write")) {
      throw Error(`Invalid manifest: ${command.id} requires workspace.write`);
    }
  }
  const { blockFlavours, inlineAttributes } = contributes;
  if (
    tier === "stable" &&
    (blockFlavours.length || inlineAttributes.length) &&
    !semver.satisfies(
      semver.minVersion(result.data.apiVersion) ?? "0.0.0",
      ">=1.4.0",
    )
  ) {
    throw Error(
      "Invalid manifest: stable editor contributions require API 1.4 or newer",
    );
  }
  if (
    new Set(blockFlavours).size !== blockFlavours.length ||
    new Set(inlineAttributes).size !== inlineAttributes.length
  ) {
    throw Error("Invalid manifest: duplicate editor contribution");
  }
  for (const flavour of blockFlavours) {
    if (!flavour.startsWith(id + ":")) {
      throw Error(`Invalid manifest: invalid block flavour ${flavour}`);
    }
  }
  const prefix = id.split(".").at(-1);
  for (const field of inlineAttributes) {
    if (
      tier !== "stable" ||
      !(
        field.startsWith(id + ".") ||
        (field.startsWith(prefix) &&
          /^[A-Z]\w*$/.test(field.slice(prefix.length)))
      )
    ) {
      throw Error(`Invalid manifest: invalid inline attribute ${field}`);
    }
  }
}
