// A small ZIP file without compression: what a Word file is made of, and several PDFs or
// pictures in one download. Texts here are short and pictures are packed already, so packing
// them again would save little and need more code on the phone.

const table = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function checksum(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = (table[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Numbers with the lowest byte first, two or four bytes long. */
const low = (...parts: [value: number, bytes: 2 | 4][]): number[] =>
  parts.flatMap(([value, bytes]) =>
    Array.from({ length: bytes }, (_, i) => (value >>> (8 * i)) & 0xff),
  );

export type ZipFile = { name: string } & ({ text: string } | { bytes: Uint8Array<ArrayBuffer> });

export function zip(files: ZipFile[], made: Date): Uint8Array<ArrayBuffer> {
  const parts = zipParts(files, made);
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let to = 0;
  for (const part of parts) {
    all.set(part, to);
    to += part.length;
  }
  return all;
}

/** The same in pieces, so that many pictures do not stand in memory twice. */
export function zipParts(files: ZipFile[], made: Date): Uint8Array<ArrayBuffer>[] {
  const time = (made.getHours() << 11) | (made.getMinutes() << 5) | (made.getSeconds() >> 1);
  // The format counts the years from 1980 on.
  const year = Math.max(0, made.getFullYear() - 1980);
  const day = (year << 9) | ((made.getMonth() + 1) << 5) | made.getDate();
  const encoder = new TextEncoder();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const list: number[] = [];
  let at = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const data = "text" in file ? encoder.encode(file.text) : file.bytes;
    // Version 2.0, names in UTF-8, no compression.
    const about = low(
      [20, 2],
      [0x0800, 2],
      [0, 2],
      [time, 2],
      [day, 2],
      [checksum(data), 4],
      [data.length, 4],
      [data.length, 4],
      [name.length, 2],
      [0, 2],
    );
    const head = Uint8Array.from([...low([0x04034b50, 4]), ...about, ...name]);
    list.push(...low([0x02014b50, 4], [20, 2]), ...about);
    list.push(...low([0, 2], [0, 2], [0, 2], [0, 4], [at, 4]), ...name);
    parts.push(head, data);
    at += head.length + data.length;
  }
  const end = low(
    [0x06054b50, 4],
    [0, 2],
    [0, 2],
    [files.length, 2],
    [files.length, 2],
    [list.length, 4],
    [at, 4],
    [0, 2],
  );
  return [...parts, Uint8Array.from(list), Uint8Array.from(end)];
}
