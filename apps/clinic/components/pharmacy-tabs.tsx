import { TabLinks } from "@corex/ui/components/tab-links";

export type PharmacyTab = "counter" | "ward" | "given" | "stock" | "changes";

/** The pages of the pharmacy; the Admin has the stock and its changes only. */
export function PharmacyTabs({
  active,
  pharmacist,
  wards,
}: {
  active: PharmacyTab;
  pharmacist: boolean;
  wards: boolean;
}) {
  const tabs: { id: PharmacyTab; href: string; label: string }[] = [
    ...(pharmacist
      ? [
          { id: "counter" as const, href: "/pharmacy", label: "Give out" },
          ...(wards ? [{ id: "ward" as const, href: "/pharmacy/ward", label: "Wards" }] : []),
          { id: "given" as const, href: "/pharmacy/given", label: "Given" },
        ]
      : []),
    { id: "stock", href: "/pharmacy/stock", label: "All medicines" },
    { id: "changes", href: "/pharmacy/changes", label: "Stock changes" },
  ];
  return (
    <TabLinks
      label="Pharmacy"
      className="mb-6"
      tabs={tabs.map((t) => ({ href: t.href, label: t.label, active: t.id === active }))}
    />
  );
}
