// What the form of a cash count sends, on the server and on a device without internet.
import { z } from "zod";
import { words } from "@/words";
import { priceOf } from "../amounts";
import { rateDivides, rateText } from "../rates";
import { jsonField } from "../sale-schema";
import { FieldError } from "../typed";

const E = words.bank.errors;
const pieces = jsonField(
  z
    .array(
      z.object({
        value: z.number().int().positive(),
        pieces: z.number().int().min(0).max(1_000_000),
      }),
    )
    .max(40),
  E.pieces,
);

export const countSchema = z.object({
  id: z.uuid(),
  account: z.uuid(),
  day: z.iso.date({ error: E.dayField }),
  counted: z.string({ error: E.count }).trim().min(1, E.count).max(40),
  seen: z.coerce.number().int(),
  reason: z.string().trim().max(500).optional(),
  pieces: pieces.optional(),
  fx_rate: rateText,
  fx_divides: rateDivides,
});

/** The sum, and the notes and coins when they make it. */
export function countAmounts(
  d: Pick<z.output<typeof countSchema>, "counted" | "pieces">,
  currency: string | undefined,
  country: string,
) {
  const counted = currency ? priceOf(d.counted, currency, country) : null;
  if (counted === null) throw new FieldError("counted", E.count);
  const used = d.pieces?.filter((p) => p.pieces > 0) ?? [];
  const make = used.reduce((sum, p) => sum + p.value * p.pieces, 0) === counted && used.length > 0;
  return { counted, pieces: make ? used : null };
}
