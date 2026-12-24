import { describe, expect, it } from "vitest";
import { neverStored } from "./offline-pages";

const ID = "6f1c2a34-52a4-4b7e-8f6a-0c9e1f2a3b4c";

describe("what stays on the device (SPEC.md 10.1)", () => {
  it.each(["/queue", `/queue/${ID}`, "/patients", "/patients/new", "/~offline"])(
    "keeps %s for work without a connection",
    (path) => expect(neverStored(path)).toBe(false),
  );
  it.each([
    "/_next/static/chunks/a1.js",
    "/icon-192.png",
    "/manifest.webmanifest",
    "/serwist/sw.js",
  ])("keeps the app's own file %s", (path) => expect(neverStored(path)).toBe(false));
  it.each([
    "/",
    `/patients/${ID}`,
    `/patients/${ID}/edit`,
    `/encounters/${ID}`,
    "/wards",
    `/wards/${ID}`,
    `/wards/${ID}/summary`,
    "/lab",
    `/lab/${ID}/print`,
    "/pharmacy",
    "/pharmacy/ward",
    "/plans",
    `/plans/${ID}`,
    "/my-patients",
    "/billing",
    "/reports/export",
    "/activity",
    "/book/mine",
    "/api/texts",
    "/a-page-of-next-year",
  ])("never keeps %s", (path) => expect(neverStored(path)).toBe(true));
});
