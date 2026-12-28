import type { DocHandle, TextRun } from "@hashieh-ext/api";

export function textRuns(
  handle: Pick<DocHandle, "textRuns">,
  id: string,
): TextRun[] {
  try {
    return handle.textRuns(id);
  } catch {
    // Custom blocks can store plain JSON in prop:text instead of Y.Text.
    return [];
  }
}

// A formatted reference also appears in the plain snapshot. Match occurrences
// individually: a paragraph can mix marks and plain tokens for the same ID.
export function* inlineReferences(text: string, runs: TextRun[] = []) {
  if (!text.includes("((") && !runs.length) {
    return;
  }
  const marked = new Map<string, number>();
  const pattern = /\(\(([\w-]+)(?:#[\w-]+)?\)\)/g;
  for (let i = 0; i < runs.length; i++) {
    const { insert, attributes } = runs[i];
    const doc = attributes?.linkedDoc;
    const ref = attributes?.linkedReference;
    if (
      typeof insert !== "string" ||
      typeof doc !== "string" ||
      !doc ||
      typeof ref !== "string"
    ) {
      continue;
    }
    // Bold, color and similar formatting can split a single link.
    let value = insert;
    while (i + 1 < runs.length) {
      const next = runs[i + 1];
      if (
        typeof next.insert !== "string" ||
        next.attributes?.linkedDoc !== doc ||
        next.attributes.linkedReference !== ref
      ) {
        break;
      }
      value += next.insert;
      i++;
    }
    for (const [token, id] of value.matchAll(pattern)) {
      if (token === `((${ref}))`) {
        marked.set(token, (marked.get(token) ?? 0) + 1);
        yield { id, doc };
      }
    }
  }
  for (const [token, id] of text.matchAll(pattern)) {
    const count = marked.get(token);
    if (count) {
      marked.set(token, count - 1);
    } else {
      yield { id, doc: undefined };
    }
  }
}
