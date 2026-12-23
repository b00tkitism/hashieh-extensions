export interface Assets {
  /**
   * An object URL of a file under `assets/` or of a worker, for this run of
   * the plugin. It is not available for the files in `lazyAssets`.
   */
  assetUrl(path: string): string;
  /**
   * The bytes of a file under `assets/`, checked against the catalog.
   *
   * List large files that not every run needs, such as fonts, models or an
   * editor bundle, in the manifest's `lazyAssets`. Installing downloads them
   * with the rest, so they work offline, but a start does not read them. Each
   * call reads the file from this device again, so keep the result while you
   * need it. Calls that overlap share one read. Downloading happens only if
   * the device has lost the file.
   *
   * Fails with `not_found` for a file the package does not have, `offline` or
   * `unavailable` if no intact copy can be had now, and the signal's reason if
   * cancelled. For a URL, use `URL.createObjectURL` and revoke it afterwards.
   */
  readAsset(path: string, options?: { signal?: AbortSignal }): Promise<Blob>;
}
