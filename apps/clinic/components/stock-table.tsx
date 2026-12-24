import { date, money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import Link from "next/link";
import { countText, STOCK_STATE, type Stock, stockState } from "@/lib/pharmacy";

export function StockBadge({ medicine, today }: { medicine: Stock; today: string }) {
  if (!medicine.active) return <Badge variant="neutral">Not in use</Badge>;
  const { label, variant } = STOCK_STATE[stockState(medicine, today)];
  return <Badge variant={variant}>{label}</Badge>;
}

export function StockTable({
  label,
  stock,
  today,
  prices = false,
}: {
  label: string;
  stock: Stock[];
  today: string;
  prices?: boolean;
}) {
  return (
    <TableScroll label={label}>
      <Table>
        <thead>
          <tr>
            <Th>Medicine</Th>
            <Th className="text-right">In stock</Th>
            <Th className="max-sm:hidden">First to expire</Th>
            {prices ? <Th className="text-right max-sm:hidden">Price for one</Th> : null}
            <Th className="max-sm:hidden">Status</Th>
          </tr>
        </thead>
        <tbody>
          {stock.map((m) => (
            <tr key={m.id}>
              <Td>
                <Link
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                  href={`/pharmacy/stock/${m.id}`}
                >
                  {m.name}
                </Link>
                <p className="text-sm text-muted">{m.form}</p>
                <span className="mt-1 block sm:hidden">
                  <StockBadge medicine={m} today={today} />
                </span>
              </Td>
              <Td className="text-right">
                <p className="font-semibold tabular-nums">{m.in_stock.toLocaleString("en-US")}</p>
                {m.promised ? <p className="text-sm text-muted">{m.promised} promised</p> : null}
                {m.past_date ? (
                  <p className="text-sm text-danger">
                    and {countText(m.past_date, m.form)} past the date
                  </p>
                ) : null}
              </Td>
              <Td className="whitespace-nowrap max-sm:hidden">
                {m.first_expiry ? date(m.first_expiry) : "-"}
              </Td>
              {prices ? (
                <Td className="text-right whitespace-nowrap max-sm:hidden">
                  {m.price_minor === null || !m.currency ? (
                    <Badge variant="warning">No price yet</Badge>
                  ) : m.price_minor === 0 ? (
                    "Free"
                  ) : (
                    money(m.price_minor, m.currency)
                  )}
                </Td>
              ) : null}
              <Td className="max-sm:hidden">
                <StockBadge medicine={m} today={today} />
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </TableScroll>
  );
}
