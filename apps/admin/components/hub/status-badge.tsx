import { Badge } from "@corex/ui/components/badge";
import { HUB_STATUS_LABELS, type HubStatus } from "@/lib/hub";

const VARIANTS = { draft: "warning", published: "brand", hidden: "neutral" } as const;

export function HubStatusBadge({ status }: { status: HubStatus }) {
  return <Badge variant={VARIANTS[status]}>{HUB_STATUS_LABELS[status]}</Badge>;
}
