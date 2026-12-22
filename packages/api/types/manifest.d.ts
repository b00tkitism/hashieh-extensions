import type { Command } from "./commands.js";
import type { Platform } from "./common.js";

export type Capability =
  | "workspace.write"
  | "storage"
  | "net"
  | "ai.generate"
  | "ai.tools";
export interface Manifest {
  id: string;
  name: string;
  description?: string;
  changelog?: string;
  icon?: string;
  version: string;
  sdkVersion: "1.0.0";
  engines?: { affine: string };
  tier: "stable" | "internals";
  main: "dist/renderer.js";
  platforms: Platform[];
  capabilities?: Capability[];
  activation?: (
    | "onStartup"
    | "onDoc"
    | "onWorkspace"
    | `on${"Block" | "Slot" | "Command"}:${string}`
  )[];
  dependencies?: Record<string, string>;
  /** Observed only while active. Does not install or activate the provider. */
  optionalDependencies?: Record<string, string>;
  contributes?: {
    commands?: Command[];
    slots?: { id: string; slot: string; title: string }[];
    settings?: { $ref: string };
    blockFlavours?: string[];
    /** Use plugin.id.field names for new attributes. */
    inlineAttributes?: string[];
  };
}
