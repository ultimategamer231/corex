import type { Path } from "./path";
import type { Shaped, TextStyle } from "./text";

/** Measures are those of the screen, 96 to the inch. */
export const A4 = { w: 793.7, h: 1122.52 } as const;

/** A picture that was opened by the person and drawn again by Corex Tools (TOOL-09). */
export type Picture = {
  width: number;
  height: number;
  /** For the screen and for picture files. */
  source: CanvasImageSource;
  /** A photo, ready for a PDF. */
  jpeg?: Uint8Array;
  /** Red, green, blue and alpha of every point, for pictures with see-through parts. */
  pixels?: () => Uint8ClampedArray | Uint8Array;
};

export type Item =
  | { kind: "fill"; path: Path; color: string }
  | { kind: "stroke"; path: Path; color: string; width: number; dash?: number[]; round?: boolean }
  | {
      kind: "text";
      /** Start of the line and its baseline. */
      x: number;
      y: number;
      text: string;
      shaped: Shaped;
      style: TextStyle;
      /** Quarter turns against the clock, for words along the side of a page. */
      turned?: boolean;
      /**
       * Where the words come from (TOOL-18): the name of the box a person can change, or
       * "fixed:" and the reason, such as a worked-out total.
       */
      from: string;
    }
  | {
      kind: "image";
      x: number;
      y: number;
      w: number;
      h: number;
      picture: Picture;
      /** Only this part of the page shows it. */
      clip?: Path;
    };

/** The name of the place of a QR code, for the program that scans it. */
export const CODE_SPOT = "fixed:code";

/** A place on the page that opens the box of a text when it is tapped. */
export type Spot = { from: string; x: number; y: number; w: number; h: number };

export type Page = { w: number; h: number; items: Item[]; spots: Spot[] };
