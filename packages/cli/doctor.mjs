import { existsSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { limits, readBounded } from "./catalog.mjs";
import { releases, validateManifest } from "./manifest.mjs";

export { releases };

export function inspectSource(dir) {
  const file = join(dir, "affine-plugin.json");
  const manifest = JSON.parse(readBounded(file, limits.manifest));
  validateManifest(manifest);
  const renderer = ["renderer.ts", "renderer.tsx"].find((name) =>
    existsSync(join(dir, name)),
  );
  if (!renderer) {
    throw Error(`Missing renderer.ts or renderer.tsx in ${dir}`);
  }
  return { file, manifest, renderer: join(dir, renderer) };
}

// Inspect manifests without executing plugins, fetching packages or changing dist.
export function diagnose(
  manifests,
  { api = releases[0], affine, platform } = {},
) {
  if (!semver.valid(api) || (affine !== undefined && !semver.valid(affine))) {
    throw Error("Use exact versions for --api and --affine");
  }
  if (
    platform &&
    !["web", "desktop", "mobile", "ios", "android"].includes(platform)
  ) {
    throw Error(`Unknown platform: ${platform}`);
  }
  const available = releases.filter((v) => semver.lte(v, api));
  if (!releases.includes(api)) {
    throw Error(`Unknown host API ${api}. Expected ${releases.join(", ")}`);
  }
  const packages = new Map();
  const errors = [],
    warnings = [],
    report = [];
  for (const m of manifests) {
    validateManifest(m);
    if (packages.has(m.id)) {
      errors.push(`Duplicate plugin ${m.id}`);
    }
    packages.set(m.id, m);
  }
  const visited = new Set();
  function visit(m, path) {
    if (path.includes(m.id)) {
      errors.push(`Dependency cycle: ${[...path, m.id].join(" → ")}`);
      return;
    }
    if (visited.has(m.id)) {
      return;
    }
    visited.add(m.id);
    const version = available.find((v) => semver.satisfies(v, m.apiVersion));
    if (!version) {
      errors.push(`${m.id} requires API ${m.apiVersion}; host provides ${api}`);
    }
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
        errors.push(
          `${m.id} requires ${id}@${range}; ${target?.version ?? "missing"}`,
        );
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
      `${m.id}@${m.version} · ${m.tier} · API ${version ?? "unavailable"} · ${m.platforms.join(", ")} · capabilities: ${m.capabilities?.join(", ") || "none"}`,
    );
  }
  for (const m of packages.values()) {
    visit(m, []);
  }
  return { report, warnings, errors };
}

export function doctor(args) {
  const options = {};
  const dirs = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (["--api", "--platform", "--affine"].includes(arg)) {
      const value = args[++i];
      if (!value || value.startsWith("-")) {
        throw Error(`Missing value for ${arg}`);
      }
      options[arg.slice(2)] = value;
    } else if (arg.startsWith("-")) {
      throw Error(`Unknown option ${arg}`);
    } else {
      dirs.push(arg);
    }
  }
  const sources = (dirs.length ? dirs : ["."]).map(inspectSource);
  const { report, warnings, errors } = diagnose(
    sources.map((s) => s.manifest),
    options,
  );
  for (const line of report) {
    console.log(line);
  }
  for (const warning of warnings) {
    console.warn(warning);
  }
  if (errors.length) {
    throw Error(errors.join("\n"));
  }
}
