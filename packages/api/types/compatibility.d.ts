/** The expected local support for optional host features. This does not ask
 * for permission or assert that a particular workspace or service is online. */
export interface FeatureCompatibility {
  readonly supported: boolean;
  /** In request order. */
  readonly missing: readonly string[];
  /** A first step. Recheck after switching clients or restoring device support. */
  readonly recovery:
    | "none"
    | "update-client"
    | "switch-platform"
    | "check-runtime";
}
