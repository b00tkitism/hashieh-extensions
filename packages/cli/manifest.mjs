import semver from "semver";
import { z } from "zod";

export const sdkVersion = "1.1.0";

// Match the host's manifest contract without importing an AFFiNE checkout.
// Validate the parsed input but keep the author's original bytes for the ZIP.
// The host's test/sdk-manifest.mjs runs test/fixtures/manifests.json through
// both validators and packages/api/affine-plugin.schema.json.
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

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(
        next[j - 1] + 1,
        row[j] + 1,
        row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    row = next;
  }
  return row.at(-1);
}

/** Say which valid name was probably meant, or list them all. */
export function suggest(value, names) {
  const [best] = names
    .map((name) => [
      distance(String(value).toLowerCase(), name.toLowerCase()),
      name,
    ])
    .sort(([a], [b]) => a - b);
  return best && best[0] <= Math.max(2, best[1].length / 4)
    ? `Did you mean "${best[1]}"?`
    : `Expected one of: ${names.join(", ")}`;
}

// Unknown fields are errors at every level. Ignoring one would leave a
// healthy report for a feature that never appears.
function object(shape) {
  const names = Object.keys(shape);
  return z
    .object(shape, {
      errorMap: (issue, { defaultError }) => ({
        message:
          issue.code === "unrecognized_keys"
            ? issue.keys
                .map((key) => `Unknown field "${key}". ${suggest(key, names)}`)
                .join(". ")
            : defaultError,
      }),
    })
    .strict();
}
const oneOf = (label, names) =>
  z.enum(names, {
    errorMap: (issue, { data, defaultError }) => ({
      message:
        issue.code === "invalid_enum_value"
          ? `Unknown ${label} "${data}". ${suggest(data, names)}`
          : defaultError,
    }),
  });

export const packagePath = /^(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/;
const name = z.string().min(1).max(200);
// AFFiNE puts it into its own sentences, which such characters could imitate.
const pluginName = name.regex(
  /^[^\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]*$/u,
  "Use one line without control characters",
);
const token = z.string().regex(/^[\w.-]+$/);
const isVersion = (value) => !!semver.valid(value);
const isUnique = (items) => new Set(items).size === items.length;
const range = z
  .string()
  .min(1)
  .refine((value) => !!semver.validRange(value), "Invalid version range");
const icon = z
  .string()
  .max(2048)
  .regex(/^[Mm][MmLlHhVvCcSsQqTtAaZz\d.,\s+-]*$/, "Expected SVG path data");
const link = z
  .string()
  .max(2048)
  .regex(/^https:\/\//, "Expected an HTTPS address")
  .url();
const file = z
  .string()
  .transform((path) => path.replace(/^\.\//, ""))
  .pipe(z.string().regex(packagePath, "Expected a path inside the package"));

export const slotNames = [
  "app.sidebar",
  "doc.sidebar",
  "settings",
  "viewer.pdf.overlay",
];
const capability = oneOf("capability", [
  "storage",
  "workspace.write",
  "net",
  "ai.generate",
  "ai.tools",
  "access.read",
  "docs.delete",
  "links.read",
  "links.publish",
  "links.copy",
  "grants.read",
  "grants.manage",
  "invites.read",
  "invites.manage",
  "invites.copy",
  "membership.read",
  "membership.invite",
  "membership.manage",
  "history.read",
  "history.restore",
  "canvas.export",
  "pdf.read",
  "clipboard.copy",
  "notes.export",
  "notes.import",
  "workbench.read",
  "workbench.navigate",
  "workbench.manage",
  "settings.open",
  "workspaces.open",
  "workspaces.create",
  "sync.read",
  "sync.retry",
  "workspaces.profile",
  "storage.limits",
  "workspaces.export",
  "workspaces.import",
  "calendar.read",
  "shortcuts.system",
  "integrations.read",
  "integrations.sync",
  "native.actions",
  "files.shared",
  "files.directory",
  "ai.conversations",
  "ai.interface",
  "records.read",
  "records.export",
  "records.write",
  "records.manage",
  "records.authorize",
  "records.files.read",
  "records.files.write",
  "storage.export",
  "storage.import",
  "records.history",
  "records.share",
  "records.delete",
  "records.drafts",
  "records.offline",
  "records.sync",
  "records.approve",
  "records.jobs",
  "records.connections",
  "records.notify",
  "records.submissions",
  "editor.fields",
  "editor.observe",
  "editor.suggest",
  "embeds.external",
  "search.provide",
  "appearance.read",
  "appearance.manage",
  "templates.read",
  "templates.manage",
  "favorites.write",
  "notes.scoped",
  "workspaces.cross",
  "notes.read",
  "mentions.notify",
  "inbox.read",
  "inbox.write",
  "members.read",
  "comments.read",
  "comments.write",
]);
const surfaces = z
  .array(oneOf("surface", ["toolbar", "more", "slash", "mobile"]))
  .nonempty()
  .refine(
    (items) =>
      isUnique(items) && !(items.includes("toolbar") && items.includes("more")),
    'List each surface once, and "toolbar" or "more", not both',
  );
const command = object({
  id: token,
  title: name,
  keybinding: name.optional(),
  keybindingScope: oneOf("scope", ["editor", "app"]).optional(),
  icon: icon.optional(),
  menus: z
    .array(
      oneOf("menu", ["doc.header", "doc.menu", "docs.context", "app.export"]),
    )
    .nonempty()
    .refine(isUnique, "Duplicate menu")
    .optional(),
  docs: object({
    write: z.boolean().optional(),
    multiple: z.boolean().optional(),
  }).optional(),
  editor: object({
    surfaces,
    title: name.optional(),
    aliases: z.array(name).optional(),
    flavours: z.array(name).nonempty().optional(),
    selection: oneOf("selection", ["text", "caret", "block"]).optional(),
    write: z.boolean().optional(),
    multiple: z.boolean().optional(),
    group: name.optional(),
    order: z.number().finite().optional(),
    description: z.string().min(1).max(400).optional(),
  }).optional(),
});
const slot = object({
  id: token,
  title: name,
  slot: oneOf("slot", slotNames),
});
const view = object({
  id: token,
  title: name,
  icon: icon.optional(),
  location: oneOf("location", ["main", "sidebar"]).optional(),
  keepMounted: z.boolean().optional(),
});

// The rules of compileAIToolSchema in the host.
function toolSchemaIssue(schema) {
  let nodes = 0;
  const isCount = (value, maximum) =>
    Number.isSafeInteger(value) && value >= 0 && value <= maximum;
  const keywords = {
    string: ["maxLength", "minLength", "enum"],
    number: ["minimum", "maximum"],
    integer: ["minimum", "maximum"],
    boolean: [],
    null: [],
    array: ["items", "maxItems", "minItems"],
    object: ["properties", "required", "additionalProperties"],
  };
  function find(item, depth, at) {
    const issue = (text) => `${at || "Schema"}: ${text}`;
    const inside = (key) => (at ? `${at}.${key}` : key);
    if (!isObject(item)) {
      return issue("expected an object");
    }
    if (++nodes > 128 || depth > 8) {
      return issue("more than 128 nodes or eight levels");
    }
    const { type, oneOf: branches, description } = item;
    const known = branches
      ? ["oneOf"]
      : Object.hasOwn(keywords, String(type)) && ["type", ...keywords[type]];
    if (!known) {
      return issue(`unknown type ${suggest(String(type), Object.keys(keywords))}`);
    }
    const extra = Object.keys(item).find(
      (key) => key !== "description" && !known.includes(key),
    );
    if (extra) {
      return issue(`unsupported keyword ${extra}`);
    }
    if (
      description !== undefined &&
      (typeof description !== "string" || description.length > 400)
    ) {
      return issue("expected a description of up to 400 characters");
    }
    if (branches) {
      return Array.isArray(branches) && branches.length > 1 && branches.length < 5
        ? first(branches, (branch, index) =>
            find(branch, depth + 1, inside(`oneOf[${index}]`)),
          )
        : issue("expected two to four alternatives in oneOf");
    }
    if (type === "string") {
      const { maxLength, minLength = 0, enum: choices } = item;
      const fits = (value) =>
        typeof value === "string" &&
        [...value].length >= minLength &&
        [...value].length <= maxLength;
      return !isCount(maxLength, 16_384) || !isCount(minLength, maxLength)
        ? issue("expected maxLength up to 16384, and no less than minLength")
        : choices === undefined ||
            (Array.isArray(choices) &&
              choices.length > 0 &&
              choices.length <= 32 &&
              choices.every(fits))
          ? undefined
          : issue("expected 1 to 32 strings of a valid length in enum");
    }
    if (type === "number" || type === "integer") {
      const bounds = [item.minimum, item.maximum].filter(
        (value) => value !== undefined,
      );
      return bounds.every(Number.isFinite) && !(bounds[0] > bounds[1])
        ? undefined
        : issue("expected minimum and maximum in order");
    }
    if (type === "array") {
      const { items, maxItems, minItems = 0 } = item;
      return isCount(maxItems, 100) && isCount(minItems, maxItems)
        ? find(items, depth + 1, inside("items"))
        : issue("expected maxItems up to 100, and no less than minItems");
    }
    if (type === "object") {
      const { properties, required, additionalProperties } = item;
      const names = isObject(properties) ? Object.keys(properties) : [];
      if (
        !isObject(properties) ||
        names.length > 32 ||
        !names.every((key) => key && key.length <= 64)
      ) {
        return issue("expected up to 32 properties with names of 1 to 64 characters");
      }
      const reserved = names.find((key) =>
        ["__proto__", "constructor", "prototype"].includes(key),
      );
      if (reserved) {
        return issue(`${reserved} is no valid property name`);
      }
      if (
        !Array.isArray(required) ||
        !isUnique(required) ||
        !required.every((key) => names.includes(key))
      ) {
        return issue("expected required to list properties once");
      }
      return additionalProperties === false
        ? first(names, (key) => find(properties[key], depth + 1, inside(key)))
        : issue("expected additionalProperties: false");
    }
    return undefined;
  }
  const first = (items, check) => {
    for (const [index, item] of items.entries()) {
      const found = check(item, index);
      if (found) {
        return found;
      }
    }
    return undefined;
  };
  return JSON.stringify(schema).length > 16_384
    ? "Schema: more than 16 KiB"
    : find(schema, 0, "");
}
const aiTool = object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{0,63}$/),
  description: z.string().trim().min(1).max(400),
  kind: oneOf("kind", ["read", "propose-edit", "propose-action"]),
  scope: oneOf("scope", ["document", "workspace"]).optional(),
  editor: oneOf("editor", ["page", "edgeless"]).optional(),
  network: z.boolean().optional(),
  inputSchema: z
    .record(z.unknown())
    .superRefine((value, context) => {
      const issue =
        value.type === "object" ? toolSchemaIssue(value) : "expected an object";
      if (issue) {
        context.addIssue({ code: "custom", message: issue });
      }
    })
    .optional(),
}).superRefine(({ kind, scope, editor }, context) => {
  if (scope === "workspace" && (kind !== "read" || editor)) {
    context.addIssue({
      code: "custom",
      path: ["scope"],
      message: 'Only a "read" tool without "editor" can have the scope "workspace"',
    });
  }
});
const changelog = z.union([
  z.string().max(2000),
  z
    .array(
      object({
        version: z.string().refine(isVersion, "Invalid version"),
        date: z
          .string()
          .regex(
            /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/,
            "Expected YYYY-MM-DD",
          )
          .optional(),
        notes: z.string().min(1).max(2000),
        breaking: z.boolean().optional(),
      }),
    )
    .nonempty()
    .max(100)
    .refine(
      (items) => isUnique(items.map((item) => item.version)),
      "Duplicate version",
    )
    .refine(
      (items) =>
        items.reduce((sum, { notes }) => sum + notes.length, 0) <= 20_000,
      "Expected at most 20,000 characters of notes",
    ),
]);
const host = z
  .string()
  .max(260)
  .regex(
    /^(?:\*|(?:\*\.(?=[^.]+\.))?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*(?::[1-9]\d{0,4})?)$/,
    'Expected a lowercase host such as "api.example.org", "*.example.org" or "*"',
  )
  .refine((value) => !(Number(value.split(":")[1]) > 65535), "Invalid port");

const schema = object({
  $schema: z.string().optional(),
  id: z.string().refine(validId, "Invalid or reserved plugin ID"),
  name: pluginName,
  description: z.string().max(400).optional(),
  changelog: changelog.optional(),
  icon: icon.optional(),
  author: object({ name, url: link.optional() }).optional(),
  homepage: link.optional(),
  repository: link.optional(),
  license: z.string().min(1).max(100).optional(),
  publisherKey: z
    .string()
    .regex(
      /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/,
      "Expected a 32-byte Ed25519 public key in base64",
    )
    .optional(),
  version: z.string().refine(isVersion, "Invalid version"),
  sdkVersion: z.enum(["1.0.0", sdkVersion]),
  requiredFeatures: z
    .array(z.string().max(64).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/))
    .min(1)
    .max(128)
    .refine(isUnique, "Duplicate required feature")
    .optional(),
  settingsVersion: z.number().int().positive().optional(),
  engines: object({ affine: range }).optional(),
  tier: oneOf("tier", ["stable", "internals", "isolated"]),
  main: z.enum(["dist/renderer.js", "dist/program.json"]),
  activation: z
    .array(
      z
        .string()
        .regex(
          /^on(Startup|Workspace|Doc|(?:Command|Block|Slot|View|AITool):[\w.:-]+)$/,
          "Unknown activation event",
        ),
    )
    .optional(),
  dependencies: z.record(identifier, range).optional(),
  optionalDependencies: z.record(identifier, range).optional(),
  capabilities: z.array(capability).optional(),
  optionalCapabilities: z
    .array(capability)
    .refine(isUnique, "Duplicate capability")
    .optional(),
  hosts: z.array(host).max(64).refine(isUnique, "Duplicate host").optional(),
  platforms: z
    .array(oneOf("platform", ["desktop", "web", "mobile", "ios", "android"]))
    .nonempty(),
  locales: z
    .record(
      z
        .string()
        .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/, "Expected a language tag"),
      file.refine((path) => path.endsWith(".json"), "Expected a JSON file"),
    )
    .optional(),
  lazyAssets: z
    .array(
      file.refine(
        (path) => path.startsWith("assets/"),
        "Expected a file under assets/",
      ),
    )
    .refine(isUnique, "Duplicate asset")
    .optional(),
  contributes: object({
    commands: z.array(command).optional(),
    slots: z.array(slot).optional(),
    views: z.array(view).optional(),
    aiTools: z.array(aiTool).max(16).optional(),
    settings: object({ $ref: file }).optional(),
    blockFlavours: z.array(z.string().regex(/^[\w.-]+:[\w-]+$/)).optional(),
    inlineAttributes: z.array(token).optional(),
  }).optional(),
});

const isObject = (value) =>
  !!value && typeof value === "object" && !Array.isArray(value);
const fields = (value) => (isObject(value) ? value : {});
const list = (value) => (Array.isArray(value) ? value : []);
const strings = (value) =>
  list(value).map((item) => (typeof item === "string" ? item : ""));
const prefixOf = (id) => id.slice(id.lastIndexOf(".") + 1);
/** Whether a command, slot, view or tool ID belongs to a plugin. */
export function owns(pluginId, id) {
  return [pluginId, prefixOf(pluginId)].some(
    (prefix) => id.startsWith(prefix + ".") && id.length > prefix.length + 1,
  );
}

// Rules that span fields. These read the raw input, so that one report also
// covers a manifest that breaks the schema elsewhere.
function relations(input, report) {
  const id = typeof input.id === "string" ? input.id : "";
  const contributes = fields(input.contributes);
  const capabilities = strings(input.capabilities);
  const optional = strings(input.optionalCapabilities);
  if ((input.tier === "isolated") !== (input.main === "dist/program.json"))
    report(["main"], "Isolated packages use dist/program.json and never a renderer");
  if (input.tier === "isolated") {
    if (input.sdkVersion !== "1.1.0")
      report(["sdkVersion"], "Isolated programs require SDK 1.1.0");
    if (!strings(input.requiredFeatures).includes("isolated-execution"))
      report(["requiredFeatures"], "Declare isolated-execution");
    if (capabilities.length > 1 || capabilities.some(key => key !== "storage"))
      report(["capabilities"], "An isolated program can request only private storage");
    if (strings(input.activation).length || input.hosts || input.icon || input.locales ||
        input.lazyAssets || input.settingsVersion !== undefined ||
        Object.keys(fields(input.dependencies)).length || input.optionalDependencies ||
        input.optionalCapabilities)
      report(["tier"], "An isolated program only runs its declared commands");
    const { commands } = contributes;
    if (!Array.isArray(commands) || !commands.length || commands.length > 16 ||
        contributes.settings ||
        ["views","slots","aiTools","inlineAttributes","blockFlavours"].some(name => contributes[name]?.length) ||
        commands.some(command => !isObject(command) || command.id?.length > 200 ||
          typeof command.title !== "string" ||
          /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(command.title) ||
          Object.keys(command).some(name => name !== "id" && name !== "title")))
      report(["contributes"], "Declare one to sixteen commands with id and title only");
  }
  if (input.sdkVersion === "1.0.0" && input.requiredFeatures !== undefined) {
    report(["sdkVersion"], "Required features need SDK 1.1.0");
  }
  if (optional.includes("workspaces.cross"))
    report(["optionalCapabilities"], "Choose cross-workspace access explicitly");
  if (capabilities.includes("workspaces.cross")) {
    if (!capabilities.includes("notes.scoped"))
      report(["capabilities"], "Cross-workspace access requires scoped notes");
    if (!strings(input.requiredFeatures).includes("cross-workspace-notes"))
      report(["requiredFeatures"], "Declare cross-workspace-notes");
  }
  if (optional.includes("notes.scoped"))
    report(["optionalCapabilities"], "A scoped package must always require notes.scoped");
  if (capabilities.includes("notes.scoped")) {
    const allowed = new Set(["notes.scoped","notes.read","workspace.write","storage","notes.export","links.read","links.publish","members.read","grants.read","grants.manage"]);
    if (capabilities.includes("workspaces.cross")) {
      allowed.add("workspaces.cross");
      allowed.add("notes.import");
    }
    if (input.tier !== "stable") report(["tier"], "Only stable packages may use scoped notes");
    if (input.sdkVersion !== "1.1.0") report(["sdkVersion"], "Scoped notes require SDK 1.1.0");
    if (!strings(input.requiredFeatures).includes("scoped-notes"))
      report(["requiredFeatures"], "Declare scoped-notes");
    if (!capabilities.includes("notes.read") || capabilities.some(key => !allowed.has(key)))
      report(["capabilities"], "Scoped notes require notes.read and only support note actions");
    if (input.optionalCapabilities)
      report(["optionalCapabilities"], "All scoped data permissions must be explicit");
    if (Object.keys(fields(input.dependencies)).length || input.optionalDependencies)
      report(["dependencies"], "Scoped packages cannot use dependencies");
    if (strings(input.activation).some(name => name !== "onWorkspace" && !name.startsWith("onCommand:")))
      report(["activation"], "Activate on a workspace or a declared command");
    const { commands } = contributes;
    if (input.settingsVersion !== undefined || !Array.isArray(commands) || !commands.length || commands.length > 16 ||
        contributes.settings ||
        ["views","slots","aiTools","inlineAttributes","blockFlavours"].some(name => contributes[name]?.length) ||
        commands.some(command => !isObject(command) || command.id?.length > 200 ||
          typeof command.title !== "string" ||
          /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(command.title) ||
          Object.keys(command).some(name => name !== "id" && name !== "title")))
      report(["contributes"], "Declare one to sixteen commands with id and title only");
  }
  if (
    input.sdkVersion === "1.0.0" &&
    [...capabilities, ...optional].some(
      (permission) =>
        permission === "access.read" ||
        permission === "docs.delete" ||
        permission.startsWith("links.") ||
        permission.startsWith("grants.") ||
        permission.startsWith("invites.") ||
        permission.startsWith("membership.") ||
        permission === "mentions.notify" ||
        permission === "inbox.read" ||
        permission === "inbox.write" ||
        permission === "notes.read" ||
        permission === "favorites.write" ||
        permission === "templates.manage" ||
        permission === "templates.read" ||
        permission === "appearance.manage" ||
        permission === "appearance.read" ||
        permission === "search.provide" ||
        permission === "embeds.external" ||
        permission === "editor.suggest" ||
        permission === "editor.observe" ||
        permission === "canvas.export" ||
        permission === "pdf.read" ||
        permission === "clipboard.copy" ||
        permission === "notes.export" ||
        permission === "notes.import" ||
        permission === "workbench.read" ||
        permission === "workbench.navigate" ||
        permission === "workbench.manage" ||
        permission === "settings.open" ||
        permission === "workspaces.open" ||
        permission === "workspaces.create" ||
        permission === "sync.read" ||
        permission === "sync.retry" ||
        permission === "workspaces.profile" ||
        permission === "storage.limits" ||
        permission === "workspaces.export" ||
        permission === "workspaces.import" ||
        permission === "calendar.read" ||
        permission === "shortcuts.system" ||
        permission === "integrations.read" ||
        permission === "integrations.sync" ||
        permission === "native.actions" ||
        permission === "files.shared" ||
        permission === "files.directory" ||
        permission === "ai.conversations" ||
        permission === "ai.interface" ||
        permission === "records.read" ||
        permission === "records.export" ||
        permission === "records.write" ||
        permission === "records.manage" ||
        permission === "records.authorize" ||
        permission === "records.files.read" ||
        permission === "records.files.write" ||
        permission === "storage.export" ||
        permission === "storage.import" ||
        permission === "records.history" ||
        permission === "records.share" ||
        permission === "records.delete" ||
        permission === "records.drafts" ||
        permission === "records.offline" ||
        permission === "records.sync" ||
        permission === "records.approve" ||
        permission === "records.jobs" ||
        permission === "records.connections" ||
        permission === "records.notify" ||
        permission === "records.submissions" ||
        permission === "editor.fields" ||
        permission.startsWith("history."),
    )
  ) {
    report(["sdkVersion"], "These permissions require SDK 1.1.0");
  }
  if (input.tier === "internals" && !input.engines) {
    report(["engines"], "Internals require engines.affine");
  }
  for (const key of Object.keys(fields(input.optionalDependencies))) {
    if (key === id || Object.hasOwn(fields(input.dependencies), key)) {
      report(
        ["optionalDependencies", key],
        `Invalid optional dependency ${key}`,
      );
    }
  }
  optional.forEach((value, index) => {
    if (value && capabilities.includes(value)) {
      report(["optionalCapabilities", index], `${value} is already required`);
    }
  });
  if (
    input.hosts !== undefined &&
    ![...capabilities, ...optional].includes("net")
  ) {
    report(["hosts"], "hosts requires the net capability");
  }
  list(contributes.aiTools).forEach((item, index) => {
    const { id: tool, kind, network } = fields(item);
    const need = (name, ...field) => {
      if (![...capabilities, ...optional].includes(name)) {
        report(
          ["contributes", "aiTools", index, ...field],
          `${tool} requires ${name}`,
        );
      }
    };
    need("ai.tools");
    if (kind === "propose-edit") {
      need("workspace.write", "kind");
    }
    if (network) {
      need("net", "network");
    }
  });
  list(contributes.commands).forEach((item, index) => {
    for (const key of ["editor", "docs"]) {
      if (
        fields(fields(item)[key]).write &&
        !capabilities.includes("workspace.write")
      ) {
        report(
          ["contributes", "commands", index, key, "write"],
          `${item.id} requires workspace.write`,
        );
      }
    }
    if (fields(item).docs && !fields(item).menus) {
      report(
        ["contributes", "commands", index, "docs"],
        `${item.id} needs menus for its docs rules`,
      );
    }
  });
  for (const key of ["commands", "slots", "views", "aiTools"]) {
    const seen = new Set();
    list(contributes[key]).forEach((item, index) => {
      const value = fields(item).id;
      if (typeof value !== "string") {
        return;
      }
      const path = ["contributes", key, index, "id"];
      if (id && !owns(id, value)) {
        report(
          path,
          `"${value}" must start with "${prefixOf(id)}." or "${id}."`,
        );
      }
      if (seen.has(value)) {
        report(path, `Duplicate ID "${value}"`);
      }
      seen.add(value);
    });
  }
  const blockFlavours = strings(contributes.blockFlavours);
  const inlineAttributes = strings(contributes.inlineAttributes);
  if (!isUnique(blockFlavours) || !isUnique(inlineAttributes)) {
    report(["contributes"], "Duplicate editor contribution");
  }
  blockFlavours.forEach((flavour, index) => {
    if (!flavour.startsWith(id + ":")) {
      report(
        ["contributes", "blockFlavours", index],
        `Invalid block flavour ${flavour}; it must start with "${id}:"`,
      );
    }
  });
  const prefix = prefixOf(id);
  inlineAttributes.forEach((field, index) => {
    if (
      !field.startsWith(id + ".") &&
      !(
        field.startsWith(prefix) &&
        /^[A-Z]\w*$/.test(field.slice(prefix.length))
      )
    ) {
      report(
        ["contributes", "inlineAttributes", index],
        `Invalid inline attribute ${field}`,
      );
    }
  });
}

// A union reports only that no form matched. Show the problems inside the
// form the author chose.
function expand(issue) {
  if (issue.code !== "invalid_union") {
    return [issue];
  }
  const chosen = issue.unionErrors.find(({ issues }) =>
    issues.every(
      ({ code, path }) =>
        code !== "invalid_type" || path.length > issue.path.length,
    ),
  );
  return chosen?.issues.flatMap(expand) ?? [issue];
}

/** Every problem in a parsed manifest, as `{ path, message }`. */
export function manifestIssues(input) {
  const result = schema.safeParse(input);
  const issues = (result.error?.issues ?? [])
    .flatMap(expand)
    .map(({ path, message }) => ({ path: path.join("."), message }));
  if (isObject(input)) {
    relations(input, (path, message) =>
      issues.push({ path: path.join("."), message }),
    );
  }
  return issues;
}

export function validateManifest(input) {
  const issues = manifestIssues(input);
  if (issues.length) {
    throw Error(
      issues
        .map(
          ({ path, message }) =>
            `Invalid manifest at ${path || "root"}: ${message}`,
        )
        .join("\n"),
    );
  }
}

/** Files the manifest names, besides those every package contains. */
export function referencedFiles(manifest) {
  const paths = [
    manifest.contributes?.settings?.$ref,
    ...Object.values(manifest.locales ?? {}),
    ...(manifest.lazyAssets ?? []),
  ];
  return [
    ...new Set(
      paths
        .filter((path) => path !== undefined)
        .map((path) => path.replace(/^\.\//, "")),
    ),
  ];
}

/**
 * The clients that `platforms` stands for. "mobile" is every phone and tablet,
 * including the native apps.
 */
export const clients = ({ platforms }) =>
  new Set(
    platforms.flatMap((platform) =>
      platform === "mobile" ? ["mobile", "ios", "android"] : platform,
    ),
  );
const claims = ({ contributes = {} }) => [
  ...(contributes.commands ?? []).map((item) => `command ${item.id}`),
  ...(contributes.inlineAttributes ?? []).map(
    (key) => `inline attribute ${key}`,
  ),
];

/**
 * IDs that two plugins cannot both use. The host refuses to enable the second
 * one. Slots, views and AI tools are kept per plugin, so those never clash,
 * and neither do plugins that no client or AFFiNE version runs together.
 */
export function conflictsBetween(a, b) {
  const [ours, theirs] = [clients(a), clients(b)];
  if (
    a.id === b.id ||
    ours.isDisjointFrom(theirs) ||
    !semver.intersects(a.engines?.affine ?? "*", b.engines?.affine ?? "*", {
      includePrerelease: true,
    })
  ) {
    return [];
  }
  const taken = new Set(claims(a));
  return claims(b)
    .filter((claim) => taken.has(claim))
    .map((claim) => `${a.id} and ${b.id} both define the ${claim}`);
}

/** `conflictsBetween` for every pair, in the order given. */
export function findConflicts(manifests) {
  const all = [...manifests];
  return all.flatMap((b, index) =>
    all.slice(0, index).flatMap((a) => conflictsBetween(a, b)),
  );
}

/** The changelog as plain text, newest release first. */
export function changelogText({ changelog }) {
  if (!Array.isArray(changelog)) {
    return changelog;
  }
  return [...changelog]
    .sort((a, b) => semver.compare(b.version, a.version))
    .map(({ version, date, notes, breaking }) => {
      const heading = date ? `${version} (${date})` : version;
      return `${heading}: ${breaking ? "Breaking. " : ""}${notes}`;
    })
    .join("\n");
}

// Accepted now so that adding the feature later cannot make a manifest
// invalid. Delete an entry in the change that makes the host act on it.
const pending = [];

/** Fields in use that this SDK release accepts but no host reads yet. */
export function pendingFields(manifest) {
  return pending.filter(([, used]) => used(manifest)).map(([field]) => field);
}
