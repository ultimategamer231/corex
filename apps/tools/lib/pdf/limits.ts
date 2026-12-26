// What a cheap phone can do without running out of memory (TOOL-16). Set after tests.

export const LIMITS = {
  /** All opened files of one job together. */
  bytes: 50 * 1024 * 1024,
  pages: 200,
  photos: 40,
} as const;
