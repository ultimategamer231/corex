import { words } from "@/words";

/** How money can be paid, for a list to choose from. */
export const METHODS = Object.entries(words.papers.methods).map(([id, name]) => ({ id, name }));
