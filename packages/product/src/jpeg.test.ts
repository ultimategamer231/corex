import { describe, expect, it } from "vitest";
import { cleanJpeg } from "./jpeg";

const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const segment = (marker: number, body: number[]) => [
  0xff,
  marker,
  (body.length + 2) >> 8,
  (body.length + 2) & 0xff,
  ...body,
];
const START = [0xff, 0xd8];
const JFIF = segment(0xe0, text("JFIF"));
const EXIF = segment(0xe1, text("Exif GPS 6.3N 10.8W"));
const COMMENT = segment(0xfe, text("taken by Ann"));
const TABLE = segment(0xdb, [1, 2, 3]);
const PICTURE = [...segment(0xda, [1, 1]), 10, 0xff, 0x00, 11, 0xff, 0xd9];
const bytes = (...parts: number[][]) => Uint8Array.from(parts.flat());

describe("cleanJpeg", () => {
  it("removes the place, the maker's notes and anything after the picture", () => {
    const cleaned = cleanJpeg(bytes(START, JFIF, EXIF, COMMENT, TABLE, PICTURE, text("<script>")));
    expect(cleaned).toEqual(bytes(START, JFIF, TABLE, PICTURE));
  });

  it("leaves a clean picture as it is", () => {
    const clean = bytes(START, JFIF, TABLE, PICTURE);
    expect(cleanJpeg(clean)).toEqual(clean);
  });

  it("refuses everything that is not a whole JPEG", () => {
    for (const bad of [
      new Uint8Array(),
      Uint8Array.from(text("<svg onload=alert(1)>")),
      Uint8Array.from([0x89, ...text("PNG")]),
      bytes(START),
      bytes(START, TABLE),
      bytes(START, segment(0xda, [1, 1]), [10, 11]),
      bytes(START, [0xff, 0xe1, 0xff, 0xff, 1]),
      bytes(START, [0xff, 0xe1, 0, 0]),
      bytes(START, text("GIF89a")),
    ])
      expect(cleanJpeg(bad)).toBeNull();
  });
});
