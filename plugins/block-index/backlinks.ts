import type { Block, DocHandle } from "@hashieh-ext/api";
import { inlineReferences, textRuns } from "../../shared/references";

export function isBacklink(
  block: Block,
  id: string,
  pointsHere: (doc: unknown) => boolean,
  handle?: DocHandle,
) {
  const { props, flavour, text } = block;
  if (flavour === "ir.abnoos.linked:transclusion") {
    return props.expression === id && pointsHere(props.sourceDoc);
  }
  if (props.blockId === id && pointsHere(props.pageId ?? props.docId)) {
    return true;
  }
  const runs = block.textRuns ?? (handle && "text" in props ? textRuns(handle, block.id) : []);
  for (const reference of inlineReferences(text, runs)) {
    if (reference.id === id && pointsHere(reference.doc)) {
      return true;
    }
  }
  return false;
}
