// Count, connect and decorate the same tokens across independent packages.
// The leading whitespace is a boundary, never part of the highlight.
export function tagMatches(text: string) {
  return text.matchAll(/(?:^|\s)#([\p{L}\p{M}\p{N}_/-]+)/gu);
}
