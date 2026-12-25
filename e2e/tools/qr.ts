import { expect, type Page } from "@playwright/test";
import jsQR from "../../apps/tools/node_modules/jsqr";

export const smallPhone = { hasTouch: true, isMobile: true, viewport: { width: 360, height: 760 } };

/** How a cheap phone may see a picture (TOOL-11). */
export type View = { width: number; blur?: number; turn?: number; pale?: number };
export const views: Record<string, View> = {
  "as it is": { width: 600 },
  small: { width: 200 },
  blurred: { width: 320, blur: 1.5 },
  pale: { width: 400, pale: 0.6 },
  turned: { width: 420, turn: 12 },
};

/** Opens a picture file in the browser and reads its QR code with a program outside of it. */
export async function readCode(
  page: Page,
  file: Buffer,
  type: string,
  view: View = { width: 600 },
): Promise<string | null> {
  const { data, width, height } = await page.evaluate(
    async ({ base64, type, view }) => {
      const image = new Image();
      image.src = `data:${type};base64,${base64}`;
      await image.decode();
      const height = Math.round((view.width * image.naturalHeight) / image.naturalWidth);
      const edge = 40;
      const canvas = document.createElement("canvas");
      canvas.width = view.width + 2 * edge;
      canvas.height = height + 2 * edge;
      const pen = canvas.getContext("2d");
      if (!pen) throw new Error("no canvas");
      pen.fillStyle = "#cfcfca";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      if (view.blur) pen.filter = `blur(${view.blur}px)`;
      pen.translate(canvas.width / 2, canvas.height / 2);
      pen.rotate(((view.turn ?? 0) * Math.PI) / 180);
      pen.globalAlpha = view.pale ?? 1;
      pen.drawImage(image, -view.width / 2, -height / 2, view.width, height);
      const points = pen.getImageData(0, 0, canvas.width, canvas.height).data;
      let text = "";
      for (let i = 0; i < points.length; i += 8192)
        text += String.fromCharCode(...points.subarray(i, i + 8192));
      return { data: btoa(text), width: canvas.width, height: canvas.height };
    },
    { base64: file.toString("base64"), type, view },
  );
  return jsQR(new Uint8ClampedArray(Buffer.from(data, "base64")), width, height)?.data ?? null;
}

/** Presses Download and gives back the file with its name. */
export async function download(page: Page): Promise<{ name: string; file: Buffer }> {
  const [saved] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await saved.createReadStream()) chunks.push(chunk as Buffer);
  return { name: saved.suggestedFilename(), file: Buffer.concat(chunks) };
}

/** Goes on to the finished page, once the tool has scanned its own picture. */
export async function next(page: Page) {
  const button = page.getByRole("button", { name: /^Next/ });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ready");
}
