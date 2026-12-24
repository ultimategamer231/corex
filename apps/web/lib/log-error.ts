/** One line in the server's log for an error the visitor sees as a plain sentence. */
export function logError(where: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`[${where}] ${message.replaceAll("\n", " ")}\n`);
}
