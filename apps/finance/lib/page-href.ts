/** The address of a page of a list, with the choices above it. */
export function pageHref(
  path: string,
  choices: Record<string, string | undefined>,
  { name = "page", at }: { name?: string; /** openedAt() */ at?: string } = {},
) {
  return (page: number) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(choices)) if (value) query.set(key, value);
    if (page > 1) {
      query.set(name, String(page));
      if (at) query.set("at", at);
    }
    return query.size ? `${path}?${query.toString()}` : path;
  };
}
