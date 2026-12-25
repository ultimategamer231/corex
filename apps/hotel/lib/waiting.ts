// What waits for somebody: in the menu, and on their dashboard.
import type { Waiting } from "./shell";

/** The numbers beside the pages in the menu. */
export function menuWaiting(): Promise<Waiting> {
  return Promise.resolve({});
}
