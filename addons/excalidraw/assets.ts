// The host verifies and caches each part separately. Four concurrent reads
// should fit even a slow mobile connection's per-request deadline.
export const editorAssets = Array.from(
  { length: 16 },
  (_, index) => `assets/editor-${String(index).padStart(2, "0")}.part`,
);
