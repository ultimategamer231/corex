// A small ZIP file without compression: what a Word file is made of. Its texts are short, so
// packing them would save little and need more code on the phone.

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

export function zip(files: { name: string; text: string }[], made: Date): Uint8Array<ArrayBuffer> {
  const time = (made.getHours() << 11) | (made.getMinutes() << 5) | (made.getSeconds() >> 1);
  // The format counts the years from 1980 on.
  const year = Math.max(0, made.getFullYear() - 1980);
  const day = (year << 9) | ((made.getMonth() + 1) << 5) | made.getDate();
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const list: number[] = [];
  let at = 0;
  for (const file of files) {
    const [name, data] = [encoder.encode(file.name), encoder.encode(file.text)];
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
  const all = new Uint8Array(at + list.length + end.length);
  let to = 0;
  for (const part of [...parts, list, end]) {
    all.set(part, to);
    to += part.length;
  }
  return all;
}
