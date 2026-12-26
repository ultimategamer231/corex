import { expect, type Page } from "@playwright/test";
import jsQR from "../../apps/tools/node_modules/jsqr";

export const smallPhone = { hasTouch: true, isMobile: true, viewport: { width: 360, height: 760 } };

/** How a cheap phone may see a picture (TOOL-11). */
export type View = { width: number; blur?: number; turn?: number; pale?: number; card?: boolean };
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
      // One card of four, as it lies on a table after cutting.
      const share = view.card ? 0.5 : 1;
      const [w, h] = [image.naturalWidth * share, image.naturalHeight * share];
      const height = Math.round((view.width * h) / w);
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
      // The last card: right and below.
      const [left, top] = [image.naturalWidth - w, image.naturalHeight - h];
      pen.drawImage(image, left, top, w, h, -view.width / 2, -height / 2, view.width, height);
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

export const goodLogo = {
  name: "logo.svg",
  mimeType: "image/svg+xml",
  buffer: Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#14532D"/><path d="M8 21h24a12 12 0 0 1-24 0z" fill="#fff"/></svg>',
  ),
};

type Form = "Picture" | "SVG" | "A4 poster" | "Table cards";

/** Goes on to the finished page, once the tool has scanned its own picture. */
export async function next(page: Page, form: Form = "Picture") {
  const button = page.getByRole("button", { name: /^Next/ });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("ready");
  await page.getByRole("button", { name: form, exact: true }).click();
}
