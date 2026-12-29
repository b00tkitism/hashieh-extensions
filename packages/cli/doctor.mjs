import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { transformSync } from "esbuild";
import semver from "semver";
import { isolatedSource } from "./isolated.mjs";
import { findPackages, isSource, limits, readBounded } from "./catalog.mjs";
import {
  findConflicts,
  owns,
  pendingFields,
  referencedFiles,
  slotNames,
  suggest,
  validateManifest,
} from "./manifest.mjs";
import { checkShortcut, takenBy } from "./shortcuts.mjs";

export { sdkVersion } from "./manifest.mjs";

export function inspectSource(dir) {
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(readBounded(file, limits.manifest));
  validateManifest(manifest);
  if (manifest.tier === "isolated")
    return { file, manifest, renderer: isolatedSource(dir, manifest).file };
  const renderer = ["renderer.ts", "renderer.tsx"].find((name) =>
    existsSync(join(dir, name)),
  );
  if (!renderer) {
    throw Error(
      `Missing renderer.ts or renderer.tsx in ${dir}${
        isSource(dir) ? "" : ". Pass a built package with --with"
      }`,
    );
  }
  return { file, manifest, renderer: join(dir, renderer) };
}

const ids = (items) => (items ?? []).map((item) => item.id);

// An event that nothing fires leaves the plugin inactive without an error.
function activationIssue(m, event, packages) {
  const [kind, target] = event.split(/:(.*)/s);
  const { contributes = {} } = m;
  const missing = (field, names) =>
    names.includes(target)
      ? undefined
      : `"${target}" is not declared in contributes.${field}.${
          names.length ? ` ${suggest(target, names)}` : ""
        }`;
  if (kind === "onSlot") {
    const own = ids(contributes.slots);
    return slotNames.includes(target) || own.includes(target)
      ? undefined
      : `Unknown slot "${target}". ${suggest(target, [...own, ...slotNames])}`;
  }
  if (kind === "onView") {
    return missing("views", ids(contributes.views));
  }
  if (kind === "onAITool") {
    return missing("aiTools", ids(contributes.aiTools));
  }
  const followed = [
    ...Object.keys(m.dependencies ?? {}),
    ...Object.keys(m.optionalDependencies ?? {}),
  ];
  if (kind === "onCommand") {
    const own = ids(contributes.commands);
    // AFFiNE's own commands contain a colon, which a plugin's cannot.
    if (own.includes(target) || target.includes(":")) {
      return undefined;
    }
    // Several plugins can share the last segment of their ID, this one too.
    const providers = followed.filter((id) => owns(id, target));
    if (!providers.length) {
      return missing("commands", own);
    }
    if (!providers.every((id) => packages.has(id))) {
      return undefined;
    }
    const names = providers.flatMap((id) =>
      ids(packages.get(id).contributes?.commands),
    );
    if (owns(m.id, target)) {
      providers.unshift(m.id);
      names.push(...own);
    }
    return names.includes(target)
      ? undefined
      : `${providers.join(" and ")} ${
          providers.length > 1 ? "do" : "does"
        } not declare the command "${target}".${
          names.length ? ` ${suggest(target, names)}` : ""
        }`;
  }
  if (kind === "onBlock") {
    if (target.startsWith("affine:")) {
      return undefined;
    }
    // A block flavour contains the full plugin ID.
    const provider = followed.find((id) => target.startsWith(id + ":"));
    if (!provider) {
      return missing("blockFlavours", contributes.blockFlavours ?? []);
    }
    const source = packages.get(provider);
    return !source || source.contributes?.blockFlavours?.includes(target)
      ? undefined
      : `${provider} does not declare the block "${target}"`;
  }
  return undefined;
}

function inspectManifest(m, packages) {
  const errors = [];
  const warnings = [];
  for (const event of m.activation ?? []) {
    const issue = activationIssue(m, event, packages);
    if (issue) {
      errors.push(`${m.id}: activation ${event}: ${issue}`);
    }
  }
  for (const command of m.contributes?.commands ?? []) {
    const { id, keybinding } = command;
    if (keybinding) {
      const found = checkShortcut(keybinding);
      const label = (text) => `${m.id}: shortcut of ${id}: ${text}`;
      errors.push(...found.errors.map(label));
      warnings.push(...found.warnings.map(label));
      const other = found.errors.length ? undefined : takenBy(keybinding);
      if (other) {
        warnings.push(
          label(
            `"${keybinding}" already belongs to ${other.owner} on ${other.on}. Choose other keys`,
          ),
        );
      }
    }
  }
  if (
    Array.isArray(m.changelog) &&
    !m.changelog.some(({ version }) => version === m.version)
  ) {
    warnings.push(`${m.id}: changelog has no entry for ${m.version}`);
  }
  const all = [...(m.capabilities ?? []), ...(m.optionalCapabilities ?? [])];
  if (all.includes("net") && !m.hosts) {
    warnings.push(
      `${m.id}: net without hosts asks the user about every server. Name them in "hosts"`,
    );
  }
  for (const field of pendingFields(m)) {
    warnings.push(`${m.id}: ${field} is accepted but has no effect yet`);
  }
  return { errors, warnings };
}

/** Under these, the keys of a schema are names, not keywords. */
const schemaNames = new Set([
  "properties",
  "patternProperties",
  "$defs",
  "definitions",
  "dependentSchemas",
  "dependencies",
]);
/** These hold values that the plugin stores, not texts. */
const schemaValues = new Set(["default", "enum", "const", "examples"]);

/** The "%key%" texts of a manifest and its settings schema. */
function textKeys(m, schema) {
  const { commands = [], slots = [], views = [] } = m.contributes ?? {};
  const texts = [
    m.name,
    m.description,
    ...(Array.isArray(m.changelog)
      ? m.changelog.map((change) => change.notes)
      : [m.changelog]),
    ...commands.flatMap(({ title, editor }) => [
      title,
      editor?.title,
      editor?.description,
      ...(editor?.aliases ?? []),
    ]),
    ...slots.map((slot) => slot.title),
    ...views.map((view) => view.title),
  ];
  const visit = (value, depth) => {
    if (!value || typeof value !== "object" || depth > 32) {
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      if (key === "title" || key === "description") {
        texts.push(child);
      }
      if (key === "enumNames" && Array.isArray(child)) {
        texts.push(...child);
      }
      if (schemaNames.has(key) && child && typeof child === "object") {
        for (const schema of Object.values(child)) {
          visit(schema, depth + 2);
        }
      } else if (!schemaValues.has(key)) {
        visit(child, depth + 1);
      }
    }
  };
  visit(schema, 0);
  return new Set(
    texts.flatMap((text) => {
      const key = typeof text === "string" && /^%([\w.-]+)%$/.exec(text)?.[1];
      return key ? [key] : [];
    }),
  );
}

/** Every "%key%" needs a text, at least in the first language listed. */
function inspectTexts(dir, m, errors, warnings) {
  // Files that cannot be read are reported already.
  const read = (path) => {
    try {
      return JSON.parse(readBounded(join(dir, path), limits.asset));
    } catch {
      return undefined;
    }
  };
  const settings = m.contributes?.settings?.$ref;
  const keys = textKeys(m, settings && read(settings));
  const files = Object.entries(m.locales ?? {});
  if (keys.size && !files.length) {
    errors.push(
      `${m.id}: %${[...keys][0]}% names a translation, but the manifest has no "locales"`,
    );
  }
  files.forEach(([tag, path], index) => {
    const texts = read(path);
    if (!texts || typeof texts !== "object") {
      return;
    }
    const missing = [...keys].filter(
      (key) => typeof texts[key] !== "string" || !texts[key].trim(),
    );
    if (missing.length) {
      // The first language is what every other one falls back to.
      (index ? warnings : errors).push(
        `${m.id}: ${path} has no text for ${missing.map((key) => `%${key}%`).join(", ")}`,
      );
    }
    const other = Object.keys(texts).filter(
      (key) => typeof texts[key] !== "string",
    );
    if (other.length) {
      warnings.push(
        `${m.id}: ${path}: only strings are used, not ${other.join(", ")} (${tag})`,
      );
    }
  });
}

function sourceFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!/^(?:dist|catalog|node_modules|assets|\..*)$/.test(entry.name)) {
        files.push(...sourceFiles(path));
      }
    } else if (entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name)) {
      files.push([path, readFileSync(path, "utf8")]);
    }
  }
  return files;
}

/** The end of the literal that starts at `start` with a bracket. */
function closing(code, start) {
  let depth = 0;
  // What a string contains is not a bracket.
  const token = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|[{}[\]()]/g;
  token.lastIndex = start;
  for (let match; (match = token.exec(code)); ) {
    if (match[0].length > 1) continue;
    depth += "{[(".includes(match[0]) ? 1 : -1;
    if (!depth) return match.index + 1;
  }
  return code.length;
}

/** The object literals in `code` that say `kind: "propose-…"` themselves. */
function* proposals(code) {
  for (let start = code.indexOf("{"); start >= 0; start = code.indexOf("{", start + 1)) {
    const text = code.slice(start, closing(code, start));
    // Only the fields of the literal itself, with their nested values apart.
    const fields = new Map();
    for (let at = 1, from = 1; at < text.length; at++) {
      if ("{[(".includes(text[at])) {
        at = closing(text, at) - 1;
      } else if (/["'`]/.test(text[at])) {
        const quote = text[at];
        while (++at < text.length && text[at] !== quote) if (text[at] === "\\") at++;
      } else if (text[at] === "," || at === text.length - 1) {
        const [, name, value] = /^\s*(\w+)\s*:([^]*)$/.exec(text.slice(from, at)) ?? [];
        if (name) fields.set(name, value.trim());
        from = at + 1;
      }
    }
    if (/^"propose-(?:edit|action)"$/.test(fields.get("kind"))) yield fields;
  }
}

/**
 * The host refuses a proposal whose `outputSchema` fits no plan. This finds one
 * that is written in the call. The types and the test kit find the others.
 */
function inspectProposals(dir, m, errors) {
  for (const [path, source] of sourceFiles(dir)) {
    if (!source.includes("propose-") || !source.includes("outputSchema")) continue;
    let code;
    try {
      code = transformSync(source, {
        loader: /x$/.test(path) ? "tsx" : "ts",
        jsx: "preserve",
        // Without comments, which can contain brackets.
        legalComments: "none",
        minifyWhitespace: true,
      }).code;
    } catch {
      continue; // The build says what is wrong with it.
    }
    for (const fields of proposals(code)) {
      const schema = fields.get("outputSchema");
      if (schema?.startsWith("{") && !/\bsummary\b/.test(schema)) {
        errors.push(
          `${m.id}: the outputSchema of ${fields.get("id") ?? "a tool"} fits no plan, so the host refuses the tool. Leave outputSchema out of a tool with kind ${fields.get("kind")}`,
        );
      }
    }
  }
}

/** Compare a manifest with the files beside it, without running any code. */
export function inspectFiles(dir, m) {
  const errors = [];
  const warnings = [];
  if (m.tier === "isolated") {
    try { isolatedSource(dir, m); } catch (error) { errors.push(error.message); }
    return { errors, warnings };
  }
  const settings = m.contributes?.settings?.$ref.replace(/^\.\//, "");
  const locales = Object.values(m.locales ?? {}).map((path) =>
    path.replace(/^\.\//, ""),
  );
  for (const path of referencedFiles(m)) {
    try {
      const bytes = readBounded(join(dir, path), limits.asset);
      if (path !== settings && !locales.includes(path)) {
        continue;
      }
      const value = JSON.parse(bytes);
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw Error("Expected a JSON object");
      }
      if (path !== settings) {
        continue;
      }
      // The host refuses to load a plugin when this is anything else.
      if (value.type !== "object") {
        throw Error('The settings schema needs "type": "object"');
      }
      const unknown = (value.required ?? []).filter(
        (key) => !Object.hasOwn(value.properties ?? {}, key),
      );
      if (unknown.length) {
        throw Error(`Required but not described: ${unknown.join(", ")}`);
      }
      for (const [key, field] of Object.entries(value.properties ?? {})) {
        if (field?.format !== "secret") {
          continue;
        }
        if (field.type !== "string" || "default" in field || "enum" in field) {
          throw Error(`The secret setting ${key} must be a string without a default`);
        }
        if (!m.capabilities?.includes("storage")) {
          throw Error(`The secret setting ${key} needs the storage capability`);
        }
      }
    } catch (error) {
      errors.push(
        `${m.id}: ${path}: ${error.code === "ENOENT" ? "File not found" : error.message}`,
      );
    }
  }
  inspectTexts(dir, m, errors, warnings);
  inspectProposals(dir, m, errors);
  const source = sourceFiles(dir)
    .map(([, text]) => text)
    .join("\n");
  for (const [kind, items] of [
    ["command", m.contributes?.commands],
    ["slot", m.contributes?.slots],
  ]) {
    for (const item of items ?? []) {
      // A plugin can also register a slot by its name, or build an ID.
      if (![item.id, item.slot].some((name) => name && source.includes(name))) {
        warnings.push(
          `${m.id}: ${kind} ${item.id} is declared, but its ID is not in the source`,
        );
      }
    }
  }
  // Menus of the editor ask a presenter only while its plugin is active.
  const early = /^(?:onStartup|onWorkspace|onDoc)$/;
  if (
    /\bcommands\s*\.\s*present\(/.test(source) &&
    m.activation?.length &&
    !m.activation.some((event) => early.test(event))
  ) {
    warnings.push(
      `${m.id}: commands.present has no effect before the plugin starts. Add onDoc to "activation"`,
    );
  }
  return { errors, warnings };
}

/**
 * Inspect manifests without executing plugins, fetching packages or changing
 * dist. `published` finds the manifest of a dependency that is not among them.
 * `dependencyErrors` repeats the errors that stop a plugin from loading here.
 */
export function diagnose(manifests, { affine, platform, published } = {}) {
  if (affine !== undefined && !semver.valid(affine)) {
    throw Error("Use an exact version for --affine");
  }
  if (
    platform &&
    !["web", "desktop", "mobile", "ios", "android"].includes(platform)
  ) {
    throw Error(`Unknown platform: ${platform}`);
  }
  const packages = new Map();
  const errors = [],
    warnings = [],
    dependencyErrors = [],
    report = [];
  for (const m of manifests) {
    validateManifest(m);
    if (packages.has(m.id)) {
      errors.push(`Duplicate plugin ${m.id}`);
    }
    packages.set(m.id, m);
  }
  const own = [...packages.values()];
  // A Map also visits what is added here, so this finds indirect ones.
  for (const m of packages.values()) {
    for (const id of Object.keys({
      ...m.dependencies,
      ...m.optionalDependencies,
    })) {
      const found = packages.has(id) ? undefined : published?.(id);
      if (found) {
        packages.set(id, found);
      }
    }
  }
  errors.push(...findConflicts(packages.values()));
  for (const m of own) {
    const found = inspectManifest(m, packages);
    errors.push(...found.errors);
    warnings.push(...found.warnings);
  }
  const visited = new Set();
  function visit(m, path) {
    if (path.includes(m.id)) {
      dependencyErrors.push(`Dependency cycle: ${[...path, m.id].join(" → ")}`);
      errors.push(dependencyErrors.at(-1));
      return;
    }
    if (visited.has(m.id)) {
      return;
    }
    visited.add(m.id);
    if (m.engines && affine && !semver.satisfies(affine, m.engines.affine)) {
      errors.push(
        `${m.id} requires AFFiNE ${m.engines.affine}; found ${affine}`,
      );
    }
    if (
      platform &&
      !m.platforms.includes(platform) &&
      !(["ios", "android"].includes(platform) && m.platforms.includes("mobile"))
    ) {
      errors.push(`${m.id} does not support ${platform}`);
    }
    for (const [id, range] of Object.entries(m.dependencies ?? {})) {
      const target = packages.get(id);
      if (!target || !semver.satisfies(target.version, range)) {
        dependencyErrors.push(
          `${m.id} requires ${id}@${range}; ${target?.version ?? "missing"}`,
        );
        errors.push(dependencyErrors.at(-1));
      } else {
        visit(target, [...path, m.id]);
      }
    }
    for (const [id, range] of Object.entries(m.optionalDependencies ?? {})) {
      if (!semver.satisfies(packages.get(id)?.version ?? "", range)) {
        warnings.push(`${m.id}: optional ${id}@${range} unavailable`);
      }
    }
    report.push(
      `${m.id}@${m.version} · ${m.tier} · SDK ${m.sdkVersion} · ${m.platforms.join(", ")} · capabilities: ${m.capabilities?.join(", ") || "none"}`,
    );
    if (m.tier === "isolated") report.push(`${m.id} runs a bounded JSON program in a host worker. It has no renderer, editor, or network access.`);
    if (m.requiredFeatures?.length) {
      report.push(
        `${m.id} requires client features ${m.requiredFeatures.join(", ")}. A client missing any keeps this release off and preserves its data.`,
      );
    }
    const net = [
      ...(m.capabilities ?? []),
      ...(m.optionalCapabilities ?? []),
    ].includes("net");
    if (net) {
      report.push(
        `${m.id}: activate() must not wait for the network. It is stopped after 10 seconds, and three failed starts in a row turn the plugin off. Register first, then start the work without awaiting it.`,
      );
    }
    if (m.capabilities?.includes("ai.generate")) {
      report.push(
        `${m.id}: AI generation sends explicit text to AFFiNE AI and may consume quota; handle unavailable/offline states.`,
      );
    }
    if (m.capabilities?.includes("ai.tools")) {
      report.push(
        `${m.id}: AI tools expose actions/results to chat; proposed edits require separate user confirmation.`,
      );
    }
  }
  for (const m of packages.values()) {
    visit(m, []);
  }
  return { report, warnings, errors, dependencyErrors };
}

// The same choice as dev makes: source first, then the first built package.
function addPackages(packages, path) {
  if (isSource(path)) {
    const { manifest } = inspectSource(path);
    packages.set(manifest.id, () => manifest);
    return;
  }
  for (const { id, read } of findPackages(path)) {
    if (!packages.has(id)) {
      packages.set(id, () => read().manifest);
    }
  }
}

export function doctor(args) {
  const options = {};
  const dirs = [];
  const packages = new Map();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const [name, inline] = arg.split(/=(.*)/s);
    if (["--platform", "--affine", "--with", "--catalog"].includes(name)) {
      const value = inline ?? args[++i];
      if (!value || value.startsWith("-")) {
        throw Error(`Missing value for ${name}`);
      }
      if (name === "--with" || name === "--catalog") {
        addPackages(packages, value);
      } else {
        options[name.slice(2)] = value;
      }
    } else if (arg.startsWith("-")) {
      throw Error(`Unknown option ${arg}`);
    } else {
      dirs.push(arg);
    }
  }
  const manifests = [];
  const found = { errors: [], warnings: [] };
  for (const dir of dirs.length ? dirs : ["."]) {
    try {
      const { manifest } = inspectSource(dir);
      manifests.push(manifest);
      const { errors, warnings } = inspectFiles(dir, manifest);
      found.errors.push(...errors);
      found.warnings.push(...warnings);
    } catch (error) {
      // Keep going, so that one run covers every plugin.
      found.errors.push(`${dir}: ${error.message}`);
    }
  }
  const { report, warnings, errors, dependencyErrors } = diagnose(manifests, {
    ...options,
    published: (id) => packages.get(id)?.(),
  });
  warnings.push(...found.warnings);
  errors.unshift(...found.errors);
  for (const line of report) {
    console.log(line);
  }
  for (const warning of warnings) {
    console.warn(warning);
  }
  if (dependencyErrors.length) {
    errors.push(
      "For a plugin that is already built, add --with <folder|zip|catalog>",
    );
  }
  if (errors.length) {
    throw Error(errors.join("\n"));
  }
}
