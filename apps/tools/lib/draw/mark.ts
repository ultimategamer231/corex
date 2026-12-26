import { tools } from "@/content/tools";
import { type Sheet, text } from "./layout";

/** Room that every page keeps free at its lower edge, with or without the line. */
export const MARK_ROOM = 48;

/**
 * The small Corex line of a download without an account (TOOL-22). Its place is always kept
 * free, so a page looks the same with and without it.
 */
export function drawMark(
  sheet: Sheet,
  place: {
    x?: number;
    w?: number;
    /** The lower edge of the part of the page that gets the line. */
    end?: number;
    bottom?: number;
    size?: number;
    color?: string;
  } = {},
) {
  const { x = 0, w = sheet.w - x, end = sheet.h } = place;
  const { bottom = 22, size = 11, color = "#5b6b6a" } = place;
  const line = text(tools.madeWith, {
    face: "sans-400",
    size,
    color,
    align: "center",
    from: "fixed:corex",
  });
  sheet.put(line, x, end - bottom - size * 1.5, w);
}
