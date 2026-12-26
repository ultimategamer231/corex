/** Structured data for search engines. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  // Without "<" the text cannot close the script element.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
