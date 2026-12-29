import type { Manifest } from "./manifest.js";

/** JSON data accepted by the isolated interpreter. Numbers are safe integers.
 * Text is plain, at most 512 UTF-16 units. */
export type IsolatedScalar = string | number | boolean;

/** A literal or a previously named result in this command. */
export type IsolatedInput = IsolatedScalar | { from: string };

export type IsolatedStep = { as: string } & (
  | { op: "platform" }
  | { op: "feature"; name: string }
  | { op: "read"; key: string; fallback: IsolatedScalar }
  | { op: "add"; left: IsolatedInput; right: IsolatedInput }
  | { op: "text"; parts: readonly IsolatedInput[] }
  | { op: "choose"; when: IsolatedInput; yes: IsolatedInput; no: IsolatedInput }
);

/** Each ID must occur in the manifest exactly once. A proposed write requires
 * reading the key in this run and explicit user confirmation. */
export interface IsolatedCommand {
  id: string;
  steps: readonly IsolatedStep[];
  result: IsolatedInput;
  save?: { key: string; value: IsolatedInput };
}

/** Contents of program.json. The CLI writes a validated data file only. */
export interface IsolatedProgram {
  version: 1;
  commands: readonly IsolatedCommand[];
}

/** The restricted tier has no renderer, plugin context or configure hook.
 * Include isolated-execution in requiredFeatures. */
export type IsolatedManifest = Pick<
  Manifest,
  | "id"
  | "name"
  | "description"
  | "author"
  | "homepage"
  | "repository"
  | "license"
  | "publisherKey"
  | "version"
  | "engines"
  | "changelog"
  | "platforms"
> & {
  tier: "isolated";
  main: "dist/program.json";
  sdkVersion: "1.1.0";
  requiredFeatures: string[];
  capabilities?: ["storage"] | [];
  contributes: { commands: { id: string; title: string }[] };
};
