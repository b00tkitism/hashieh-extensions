/** Links as the app makes them, for tests with a fake context. */
export const links = {
  link: (ws, { doc, block, mode }) =>
    `https://app.test/workspace/${ws.id}/${doc}?mode=${mode}&blockIds=${block}`,
  parseLink(text) {
    const url = new URL(text, "https://app.test");
    const path = url.pathname.match(/^\/workspace\/([^/]+)\/([^/]+)/);
    if (url.origin !== "https://app.test" || !path) {
      return undefined;
    }
    try {
      const [workspace, doc] = path.slice(1).map(decodeURIComponent);
      const blocks = url.searchParams.get("blockIds")?.split(",") ?? [];
      return { workspace, doc, blocks, elements: [] };
    } catch {
      return undefined;
    }
  },
};
