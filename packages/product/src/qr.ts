import { encode } from "uqr";

/** A QR code as one SVG path in a square of `size` units, with the quiet border included. */
export function qrPath(text: string): { size: number; path: string } {
  const { data, size } = encode(text, { ecc: "M", border: 2 });
  let path = "";
  data.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      // Neighbouring dark squares join into one, so no light lines show between them.
      let width = 1;
      while (row[x + width]) width++;
      path += `M${x} ${y}h${width}v1h-${width}z`;
      x += width - 1;
    }
  });
  return { size, path };
}
