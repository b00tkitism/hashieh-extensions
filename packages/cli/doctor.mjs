import { existsSync } from "node:fs";
import { join } from "node:path";
import semver from "semver";
import { limits, readBounded } from "./catalog.mjs";
import { validateManifest } from "./manifest.mjs";

export { sdkVersion } from "./manifest.mjs";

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
export function diagnose(manifests, { affine, platform } = {}) {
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
      `${m.id}@${m.version} · ${m.tier} · SDK ${m.sdkVersion} · ${m.platforms.join(", ")} · capabilities: ${m.capabilities?.join(", ") || "none"}`,
    );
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
  return { report, warnings, errors };
}

export function doctor(args) {
  const options = {};
  const dirs = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (["--platform", "--affine"].includes(arg)) {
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
