import type { Doc } from 'yjs';
/**
 * Yjs remembers positions in each list and text to find the next one faster.
 * An update from another device makes them wrong, but Yjs forgets them only
 * right before it calls the listeners of that very list. A listener of anything
 * else in the same update can run earlier. What it then inserts, moves or
 * deletes would be some places off, on every device, or not possible at all.
 *
 * After a call with a document, Yjs forgets them for all lists before it calls
 * any listener, and before anything writes. Later calls cost next to nothing.
 * They are only needed right before a write that may be part of a transaction
 * that has applied an update itself.
 */
export declare function keepPositionsRight(doc: Doc): void;
