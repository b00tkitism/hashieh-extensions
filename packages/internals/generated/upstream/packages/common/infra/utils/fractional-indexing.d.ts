/**
 * generate a key between a and b, the result key is always satisfied with a < result < b.
 * the key always has a random suffix, so there is no need to worry about collision.
 *
 * Inputs may also be the short, unsuffixed keys of built-in workspace fields.
 */
export declare function generateFractionalIndexingKeyBetween(a: string | null, b: string | null): string;
