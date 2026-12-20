// Count and decorate the same tokens.
// The leading whitespace is a boundary, never part of the highlight.
export function tagMatches(text: string) {
  return text.matchAll(/(?:^|\s)#([\p{L}\p{M}\p{N}_/-]+)/gu);
}
