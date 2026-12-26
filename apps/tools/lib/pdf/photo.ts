"use client";

import { openPicture } from "../draw/open-picture";
import type { Picture } from "../draw/page";
import { ToolError } from "../errors";

/** A photo in the job: the file it comes from, and what goes into the PDF. */
export type Photo = {
  id: string;
  caption: string;
  file: File;
  turn: number;
  picture: Picture;
  /** Address of the small picture for the screen. */
  small: string;
};

/** Sharp enough to read a paper on a printed page, and small enough to send. */
const LONGEST = 1800;
const QUALITY = 0.8;
const SMALL = 480;

/**
 * Opens a photo: turned the right way up, smaller, and without its place, its camera and its
 * time, because it is drawn again (TOOL-17). In memory stays the packed photo and a small
 * picture; forty photos as drawn points would be too much for a phone.
 */
export async function openPhoto(file: File, id: string, turn = 0): Promise<Photo> {
  const { data, width, height } = await openPicture(file, LONGEST, {
    photo: true,
    quality: QUALITY,
    turn,
  });
  const jpeg = Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const image = new Image();
  image.src = data;
  await image.decode().catch(() => {
    throw new ToolError("no-memory");
  });
  const scale = Math.min(1, SMALL / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const pen = canvas.getContext("2d");
  if (!pen) throw new ToolError("no-memory");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return {
    id,
    caption: file.name,
    file,
    turn,
    picture: { width, height, source: canvas, jpeg },
    small: canvas.toDataURL("image/jpeg", 0.8),
  };
}
