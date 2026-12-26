import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
} from "@playwright/test";
import http from "node:http";
import type { AddressInfo } from "node:net";

/** One request that left the browser, whoever sent it: a page, a worker or a beacon. */
export type Sent = {
  at: number;
  method: string;
  url: URL;
  headers: string;
  body: Buffer;
  /** Bytes of the answer, compressed as they arrive. */
  bytes: number;
};

/**
 * A browser whose whole network runs through a counter outside of it. Tests that listen
 * inside the browser can miss a worker or a beacon; this cannot (TOOL-01, TOOL-02).
 */
export async function watchedBrowser(browser: Browser, options: BrowserContextOptions = {}) {
  const sent: Sent[] = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    const entry: Sent = {
      at: Date.now(),
      method: request.method ?? "",
      url: new URL(request.url ?? "/", `http://${request.headers.host ?? "unknown"}`),
      headers: JSON.stringify(request.rawHeaders),
      body: Buffer.alloc(0),
      bytes: 0,
    };
    sent.push(entry);
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      entry.body = Buffer.concat(chunks);
      if (entry.url.hostname !== "localhost") {
        response.writeHead(502).end();
        return;
      }
      const onward = http.request(
        entry.url,
        { method: request.method, headers: request.headers },
        (answer) => {
          response.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.on("data", (chunk: Buffer) => (entry.bytes += chunk.length));
          answer.pipe(response);
        },
      );
      onward.on("error", () => response.destroy());
      onward.end(entry.body);
    });
  });
  // An encrypted connection to somewhere else: the name is written down, the way is closed.
  server.on("connect", (request, socket) => {
    sent.push({
      at: Date.now(),
      method: "CONNECT",
      url: new URL(`https://${request.url ?? "unknown"}`),
      headers: "",
      body: Buffer.alloc(0),
      bytes: 0,
    });
    socket.end("HTTP/1.1 502 Closed\r\n\r\n");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const context: BrowserContext = await browser.newContext({
    ...options,
    proxy: { server: `http://127.0.0.1:${port}`, bypass: "<-loopback>" },
  });
  return {
    context,
    sent,
    async close() {
      await context.close();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** Every form in which a word could travel: plain, for an address, base64, hex, escaped. */
function shapes(word: string): string[] {
  const bytes = Buffer.from(word);
  const base64 = [0, 1, 2].map((shift) => {
    // The first and last signs depend on the neighbours, so only the sure middle counts.
    const text = Buffer.concat([Buffer.alloc(shift), bytes]).toString("base64");
    return text.slice(shift === 0 ? 0 : 4, Math.floor((bytes.length + shift) / 3) * 4);
  });
  return [
    word,
    encodeURIComponent(word),
    ...base64,
    ...base64.map((text) => text.replaceAll("+", "-").replaceAll("/", "_")),
    bytes.toString("hex"),
    [...word].map((c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`).join(""),
    [...word].reverse().join(""),
    Buffer.from(word, "utf16le").toString("latin1"),
  ];
}

/** The requests that carry one of the words, in any shape. Upper and lower case count alike. */
export function leaks(sent: Sent[], words: string[]): string[] {
  const looked = words.flatMap((word) =>
    shapes(word).map((shape) => ({ word, shape: shape.toLowerCase() })),
  );
  return sent.flatMap((request) => {
    const text = [
      request.url.href,
      safeDecode(request.url.href),
      request.headers,
      request.body.toString("latin1"),
      request.body.toString("utf8"),
    ]
      .join("\n")
      .toLowerCase();
    return looked
      .filter(({ shape }) => text.includes(shape))
      .map(({ word }) => `${word} in ${request.method} ${request.url.href}`);
  });
}

function safeDecode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * Requests that are not Corex's own page files (TOOL-01, second proof). Account pages are
 * the only ones that may send something, and only with `account`.
 */
export function notAllowed(sent: Sent[], { account = false } = {}): string[] {
  return sent
    .filter(({ method, url }) => {
      if (method === "CONNECT") return true;
      if (url.hostname !== "localhost") return true;
      if (account && url.pathname.startsWith("/api/account")) return false;
      if (method !== "GET") return true;
      // Next.js marks its page data with "_rsc"; nothing else may stand behind a "?".
      return [...url.searchParams.keys()].some((name) => name !== "_rsc" && name !== "dpl");
    })
    .map(({ method, url }) => `${method} ${url.href}`);
}

/** Waits until the service worker keeps this page, so that it works without internet. */
export async function keptForOffline(page: Page, path: string) {
  await expect
    .poll(() =>
      page.evaluate(async (address) => {
        const pages = await caches.open("corex-tools-pages");
        return (await pages.match(location.origin + address)) !== undefined;
      }, path),
    )
    .toBe(true);
}

/** Waits until the parts that a tool needs later are here and kept as well (TOOL-03). */
export async function warmed(page: Page) {
  await page.waitForFunction(
    () =>
      performance.getEntriesByName("corex-tools-warm-done").length > 0 &&
      document.readyState === "complete",
  );
  await page.waitForLoadState("networkidle");
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const wanted = performance
          .getEntriesByType("resource")
          .map((entry) => entry.name)
          .filter((name) => /\/(fonts|_next\/static)\/.*\.(js|css|ttf)/.test(name));
        const kept = await caches.open("corex-tools-files");
        const there = await Promise.all(wanted.map((name) => kept.match(name)));
        return there.filter((answer) => !answer).length;
      }),
    )
    .toBe(0);
}
