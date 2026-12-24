import { formatDateTime } from "@corex/core/dates";
import { date } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { PAGE_SIZE } from "@corex/ui/components/pagination";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import Link from "next/link";
import type { ClinicDb } from "@/lib/supabase";

const KIND = {
  delivery: { label: "Delivery", variant: "brand" },
  given: { label: "Given out", variant: "neutral" },
  undo: { label: "Taken back", variant: "warning" },
  count: { label: "Count", variant: "warning" },
} as const;
export type MoveKind = keyof typeof KIND;
export const MOVE_KINDS = Object.keys(KIND) as MoveKind[];

export type Move = {
  id: string;
  medicine_id: string;
  medicine: string;
  batch_no: string | null;
  expires_on: string;
  kind: string;
  quantity: number;
  left_after: number;
  reason: string | null;
  supplier: string | null;
  moved_by: string | null;
  moved_at: string;
  total: number;
};
export const loadMoves = async (
  db: ClinicDb,
  { page, medicine, kind }: { page: number; medicine?: string; kind?: MoveKind },
): Promise<Move[]> =>
  rows(
    await db.rpc("stock_history", {
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
      ...(medicine ? { p_medicine_id: medicine } : {}),
      ...(kind ? { p_kind: kind } : {}),
    }),
  );

export function StockHistory({
  label,
  moves,
  timezone,
  names = false,
}: {
  label: string;
  moves: Move[];
  timezone: string;
  /** Several medicines in one list. */
  names?: boolean;
}) {
  return (
    <TableScroll label={label}>
      <Table>
        <thead>
          <tr>
            {names ? <Th>Medicine</Th> : null}
            <Th>What</Th>
            <Th className="text-right">Change</Th>
            <Th className="text-right">Left in the batch</Th>
            <Th>By</Th>
          </tr>
        </thead>
        <tbody>
          {moves.map((v) => {
            const kind = KIND[v.kind as MoveKind];
            return (
              <tr key={v.id}>
                {names ? (
                  <Td>
                    <Link
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                      href={`/pharmacy/stock/${v.medicine_id}`}
                    >
                      {v.medicine}
                    </Link>
                  </Td>
                ) : null}
                <Td>
                  <Badge variant={kind.variant}>{kind.label}</Badge>
                  {(v.reason ?? v.supplier) ? (
                    <p className="mt-1 min-w-40 text-sm text-ink-soft">{v.reason ?? v.supplier}</p>
                  ) : null}
                  <p className="mt-1 text-sm text-muted">
                    {v.batch_no ? `Batch ${v.batch_no}, until ` : "Until "}
                    {date(v.expires_on)}
                  </p>
                </Td>
                <Td className="text-right font-semibold tabular-nums">
                  {v.quantity > 0 ? "+" : "−"}
                  {Math.abs(v.quantity).toLocaleString("en-US")}
                </Td>
                <Td className="text-right tabular-nums">{v.left_after.toLocaleString("en-US")}</Td>
                <Td>
                  <p>{v.moved_by ?? "The system"}</p>
                  <p className="text-sm whitespace-nowrap text-muted">
                    {formatDateTime(v.moved_at, timezone)}
                  </p>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </TableScroll>
  );
}
