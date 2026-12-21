import type { DocHandle } from "@affine-ext/api";

export const colors = {
  Yellow: "#ffdc00",
  Green: "#4bce83",
  Blue: "#42a5ff",
  Pink: "#ff75ac",
};
export type Mark = {
  x: number;
  y: number;
  width: number;
  height: number;
  note: string;
  id: string;
  color?: keyof typeof colors;
};
type Edit = {
  id: string;
  page: number;
  replaces: string[];
  mark: Mark | null;
};
export type Highlight = {
  mark: Mark;
  page: number;
  heads: string[];
  versions: (Mark | null)[];
};

// Keep the anchor independent of the edit ID. Unrelated highlights, and
// concurrent edits of one highlight, never share a mutable page array.
export function highlights(doc: DocHandle, block: string, page?: number) {
  const entries = {
    ...doc.ext(block).entries(),
    ...doc.records?.(block).entries(),
  };
  const pages = new Map<number, Map<string, Map<string, Mark | null>>>();
  const replaced = new Set<string>();
  const add = (n: number, id: string, key: string, mark: Mark | null) => {
    if (
      !Number.isSafeInteger(n) ||
      n < 0 ||
      (page !== undefined && n !== page)
    ) {
      return;
    }
    const groups = pages.get(n) ?? new Map<string, Map<string, Mark | null>>();
    const revisions = groups.get(id) ?? new Map<string, Mark | null>();
    revisions.set(key, mark);
    groups.set(id, revisions);
    pages.set(n, groups);
  };
  for (const [key, value] of Object.entries(entries)) {
    if (key.startsWith("page:") && Array.isArray(value)) {
      for (const mark of value as Mark[]) {
        if (typeof mark?.id === "string") {
          add(Number(key.slice(5)), mark.id, `${key}:${mark.id}`, mark);
        }
      }
    } else if (key.startsWith("highlight:")) {
      const edit = value as Edit;
      if (
        typeof edit?.id !== "string" ||
        !Array.isArray(edit.replaces) ||
        (edit.mark !== null && edit.mark?.id !== edit.id)
      ) {
        continue;
      }
      for (const prev of edit.replaces) {
        replaced.add(prev);
      }
      add(edit.page, edit.id, key, edit.mark);
    }
  }
  const result: Highlight[] = [];
  for (const [n, groups] of pages) {
    for (const revisions of groups.values()) {
      const heads = [...revisions.keys()]
        .filter((k) => !replaced.has(k))
        .sort();
      const versions = heads.map((k) => revisions.get(k)!);
      const mark = versions.find((m) => m !== null);
      if (mark) {
        result.push({ mark, page: n, heads, versions });
      }
    }
  }
  return result;
}

export function saveHighlight(
  doc: DocHandle,
  block: string,
  page: number,
  mark: Mark | null,
  original?: Highlight,
) {
  const id = original?.mark.id ?? mark?.id;
  if (!id) {
    throw Error("Missing highlight");
  }
  if (original) {
    const current = highlights(doc, block, page).find((h) => h.mark.id === id);
    if (JSON.stringify(original) !== JSON.stringify(current)) {
      return "Highlight changed. Reopen it to see the latest version.";
    }
  }
  const edit: Edit = { id, page, mark, replaces: original?.heads ?? [] };
  doc.transact(() => {
    const records = doc.records?.(block) ?? doc.ext(block);
    records.set(`highlight:${crypto.randomUUID()}`, edit);
  });
}
