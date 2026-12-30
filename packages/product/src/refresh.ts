import { revalidatePath } from "next/cache";

/**
 * Pages show what was just saved. "/" means every page behind the sign-in. The real "/" also
 * throws away the finished files: the server then builds the service worker again, which a
 * published server cannot (its source is not there), or as a new version that replaces the
 * running one in the middle of a visit.
 */
export function refreshPages(...paths: string[]) {
  for (const path of paths) revalidatePath(path === "/" ? "/(app)" : path, "layout");
}
