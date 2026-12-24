import { notFound } from "next/navigation";

/** Any other address under /hub: the hub's own "not found" page, with its menu. */
export default function MissingHubPage() {
  notFound();
}
