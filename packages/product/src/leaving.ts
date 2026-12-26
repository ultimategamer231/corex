/**
 * True when a server action answered with "go to another page". Next.js opens that page itself
 * and hands the answer to the caller as an error, so a `catch` around the action sees it too.
 */
export function isLeaving(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    String(error.digest).startsWith("NEXT_REDIRECT")
  );
}
