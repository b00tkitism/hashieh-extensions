// Test-only verified bytes, shared by the synthetic browser and app catalogs.
import {
  isolatedManifest as manifest,
  isolatedProgram as program,
} from "./isolated.ts";

export function isolatedPackage() {
  return {
    manifest,
    files: {
      "affine-plugin.json": JSON.stringify(manifest),
      [manifest.main]: JSON.stringify(program),
    },
  };
}
