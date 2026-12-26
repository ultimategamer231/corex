// The pictures that WhatsApp, Facebook and others show with a link to Corex Tools. They are
// drawn once, while the app is built, from real results of the tools (content/art).
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { SharePicture } from "@/lib/seo";

export const dynamic = "force-static";
export const dynamicParams = false;

type Sheet = { art: string; width: number; left: number; top: number; turn: number };

// A sheet of A4 is 1.414 times as high as it is wide; a code is square.
const pictures: Record<SharePicture, { title: string; text: string; sheets: Sheet[] }> = {
  home: {
    title: "Make it on your phone. It stays on your phone.",
    text: "Invoices, receipts, CVs, QR codes and PDFs",
    sheets: [
      { art: "cv-modern", width: 270, left: 690, top: 150, turn: -6 },
      { art: "invoice", width: 300, left: 850, top: 80, turn: 4 },
    ],
  },
  qr: {
    title: "Make a QR code",
    text: "For WhatsApp, a website, Wi-Fi or a contact card. With your logo, as a poster.",
    sheets: [{ art: "qr-code", width: 390, left: 740, top: 120, turn: 0 }],
  },
  invoices: {
    title: "Make an invoice or a receipt",
    text: "In US or Liberian dollars, with your logo. Send it by WhatsApp.",
    sheets: [{ art: "invoice", width: 430, left: 720, top: 70, turn: 3 }],
  },
  cv: {
    title: "Write your CV",
    text: "One step at a time, with examples. Get it as a PDF or for Word.",
    sheets: [
      { art: "cv-student", width: 310, left: 670, top: 130, turn: -5 },
      { art: "cv-modern", width: 330, left: 815, top: 80, turn: 3 },
    ],
  },
  pdf: {
    title: "Work on a PDF",
    text: "Join and split files, move pages, or turn photos into one PDF.",
    sheets: [],
  },
};

export function generateStaticParams() {
  return Object.keys(pictures).map((name) => ({ picture: `${name}.png` }));
}

// One folder each: with a path that can be anything, the whole project is packed on the server.
const font = (name: string) => readFile(join(process.cwd(), "public/fonts", name));
const drawing = (name: string) => readFile(join(process.cwd(), "content/art", `${name}.svg`));

export async function GET(_request: Request, context: { params: Promise<{ picture: string }> }) {
  const name = (await context.params).picture.replace(/\.png$/, "") as SharePicture;
  const { title, text, sheets } = pictures[name];
  const [display, sans, ...drawings] = await Promise.all([
    font("display-800.v1.ttf"),
    font("sans-400.v1.ttf"),
    ...sheets.map(({ art }) => drawing(art)),
  ]);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        overflow: "hidden",
        background: "#064644",
        color: "#ffffff",
        fontFamily: "Sans",
      }}
    >
      <div
        style={{
          position: "absolute",
          right: -110,
          top: 0,
          bottom: 0,
          width: 560,
          background: "#0b6a67",
          transform: "skewX(-14deg)",
        }}
      />
      <div
        style={{
          position: "absolute",
          right: 450,
          top: 0,
          bottom: 0,
          width: 32,
          background: "#ff5a12",
          transform: "skewX(-14deg)",
        }}
      />
      {sheets.map((sheet, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- drawn into a picture, not a page
        <img
          key={sheet.art}
          alt=""
          src={`data:image/svg+xml;base64,${(drawings[i] ?? Buffer.alloc(0)).toString("base64")}`}
          width={sheet.width}
          height={Math.round(sheet.width * (sheet.art === "qr-code" ? 1 : 1.4143))}
          style={{
            position: "absolute",
            left: sheet.left,
            top: sheet.top,
            background: "#ffffff",
            transform: `rotate(${sheet.turn}deg)`,
            boxShadow: "0 24px 48px rgba(3, 30, 28, 0.5)",
            ...(sheet.art === "qr-code" ? { padding: 20, borderRadius: 28 } : {}),
          }}
        />
      ))}
      {name === "pdf"
        ? [1, 2, 3].map((page) => (
            <div
              key={page}
              style={{
                position: "absolute",
                left: 640 + page * 90,
                top: 20 + page * 75,
                width: 240,
                height: 320,
                padding: 26,
                display: "flex",
                background: "#ffffff",
                color: "#064644",
                fontFamily: "Display",
                fontSize: 84,
                lineHeight: 1,
                boxShadow: "0 18px 40px rgba(3, 30, 28, 0.5)",
              }}
            >
              {String(page)}
            </div>
          ))
        : null}
      <div
        style={{
          position: "absolute",
          left: 72,
          top: 64,
          bottom: 64,
          width: 540,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", fontFamily: "Display", fontSize: 38, letterSpacing: -1 }}>
          Core<span style={{ color: "#ff7a3d" }}>X</span>
          <span style={{ marginLeft: 14 }}>Tools</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontFamily: "Display",
              fontSize: name === "home" ? 62 : 72,
              lineHeight: 1.04,
              letterSpacing: -2.4,
            }}
          >
            {title}
          </div>
          <div style={{ marginTop: 24, fontSize: 31, lineHeight: 1.35, color: "#cfe3e1" }}>
            {text}
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 27, color: "#cfe3e1" }}>
          Free, at tools.corexlr.com
        </div>
      </div>
    </div>,
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: "Display", data: display, weight: 800 },
        { name: "Sans", data: sans, weight: 400 },
      ],
    },
  );
}
