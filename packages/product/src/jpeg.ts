/** Largest photo the server accepts; the form sends about 60 KB. */
export const MAX_PHOTO_BYTES = 500_000;

const hasLength = (marker: number) => marker !== 0x01 && !(marker >= 0xd0 && marker <= 0xd9);

/**
 * The same picture without what a phone adds to it: the place and time it was taken, the
 * phone's name, a small copy of the original. Null when the bytes are not a JPEG picture.
 */
export function cleanJpeg(bytes: Uint8Array): Uint8Array | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (!hasLength(marker)) return null;
    const size = 2 + ((bytes[at + 2] ?? 0) << 8) + (bytes[at + 3] ?? 0);
    if (size < 4 || at + size > bytes.length) return null;
    if (marker === 0xda) {
      // The picture itself, up to its end mark. Anything after that is dropped.
      const end = endOfImage(bytes, at + size);
      if (end === null) return null;
      kept.push(bytes.subarray(at, end));
      return join(kept);
    }
    // APP0 (JFIF) and APP14 (colors) belong to the picture; the rest is about its maker.
    const extra = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!extra) kept.push(bytes.subarray(at, at + size));
    at += size;
  }
  return null;
}

function endOfImage(bytes: Uint8Array, from: number): number | null {
  for (let i = from; i + 1 < bytes.length; i += 1)
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd9) return i + 2;
  return null;
}

function join(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
