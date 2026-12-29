// Rules for what a service worker may keep on the device (SPEC.md 10.2). The page rules
// live in each app's app/sw.ts; this one looks at the answer itself, so that a new
// download at any address is covered.

/** A PDF, a spreadsheet or any other file to download: these carry personal data. */
export function isDocument(response: Pick<Response, "headers">): boolean {
  const type = response.headers.get("Content-Type") ?? "";
  return (
    response.headers.has("Content-Disposition") ||
    /^application\/(pdf|zip|octet-stream|vnd\.)|^text\/csv/i.test(type)
  );
}

const keepNoDocuments = {
  // Null means: answer the page, but keep nothing.
  cacheWillUpdate: ({ response }: { response: Response }): Promise<Response | null> =>
    Promise.resolve(isDocument(response) ? null : response),
};

/** Adds the rule to every strategy that stores answers. */
export function withoutDocuments<T extends { handler: unknown }>(caching: T[]): T[] {
  for (const { handler } of caching) {
    const plugins = (handler as { plugins?: unknown } | null)?.plugins;
    // A strategy without a list of plugins would keep documents again, so fail loudly.
    if (!Array.isArray(plugins)) throw new Error("This caching rule cannot be limited");
    plugins.push(keepNoDocuments);
  }
  return caching;
}

/**
 * After every step to another page the browser asks the worker to load that page again, to
 * keep it. For a page that is never kept that would only cost mobile data, so nothing is loaded.
 */
export const noSecondLoad = (neverStored: (pathname: string) => boolean) => ({
  matcher: ({ event, url }: { event: Pick<Event, "type">; url: URL }): boolean =>
    event.type === "message" && neverStored(url.pathname),
  handler: (): Promise<Response> => Promise.resolve(new Response(null, { status: 204 })),
});
