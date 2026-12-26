import { expect, it } from "vitest";
import { isKeptPage, isPageFile } from "./offline";

it("keeps Corex's own files and the tool pages", () => {
  for (const path of [
    "/_next/static/chunks/0a-b_c.js",
    "/icon-192.png",
    "/fonts/inter.ttf",
    "/pdf-files/6.5.438/LiberationSans-Regular.ttf",
  ])
    expect(isPageFile(path), path).toBe(true);
  for (const path of ["/", "/qr", "/pdf/photos", "/invoices/saved"])
    expect(isKeptPage(path), path).toBe(true);
});

it("keeps nothing about an account and nothing that is not a page file", () => {
  for (const path of ["/account", "/stop/abc", "/api/code", "/qrx", "/admin"])
    expect(isKeptPage(path), path).toBe(false);
  for (const path of ["/api/code", "/_next/data/x.json", "/_next/image", "/account"])
    expect(isPageFile(path), path).toBe(false);
});
