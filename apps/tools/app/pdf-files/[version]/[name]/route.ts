import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

// Letters and picture kinds that pdf.js loads only when a file needs them. They come from the
// package itself, so they always fit its version, and never from another website.
export const dynamic = "force-static";
export const dynamicParams = false;

const folder = join(process.cwd(), "node_modules/pdfjs-dist");

async function files() {
  const lists = await Promise.all(
    [
      { part: "cmaps", fits: /\.bcmap$/ },
      { part: "standard_fonts", fits: /\.(pfb|ttf)$/ },
      { part: "wasm", fits: /^(jbig2|openjpeg)_nowasm_fallback\.js$/ },
    ].map(async ({ part, fits }) =>
      (await readdir(join(folder, part)))
        .filter((name) => fits.test(name))
        .map((name) => ({ part, name })),
    ),
  );
  return lists.flat();
}

export async function generateStaticParams() {
  const { version } = JSON.parse(await readFile(join(folder, "package.json"), "utf8")) as {
    version: string;
  };
  return (await files()).map(({ name }) => ({ version, name }));
}

export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const file = (await files()).find((one) => one.name === name);
  if (!file) return new Response(null, { status: 404 });
  return new Response(await readFile(join(folder, file.part, name)), {
    headers: {
      "Content-Type": name.endsWith(".js") ? "text/javascript" : "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
