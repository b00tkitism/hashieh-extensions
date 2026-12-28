import type { DocLink, Docs } from "@hashieh-ext/api";

/**
 * The block that a copied link names. Any site will do, because a server can
 * have several addresses, so compare the workspace.
 */
export function blockLink(
  docs: Pick<Docs, "parseLink">,
  text: string,
): (DocLink & { block: string }) | undefined {
  try {
    const { pathname, search } = new URL(text, "https://local.invalid");
    const link = docs.parseLink(pathname + search);
    const block = link?.blocks[0];
    return link && block ? { ...link, block } : undefined;
  } catch {
    return undefined;
  }
}
