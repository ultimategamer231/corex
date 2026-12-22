import { describe, expect, it } from "vitest";
import {
  compareVersions,
  DEFAULT_PREFS,
  fromApp,
  installHash,
  minVersionFrom,
  prefsFrom,
  registerError,
  registerSchema,
} from "./app-device";

const installId = "A".repeat(43);

describe("Corex Admin app helpers", () => {
  it("compares versions part by part, not as text", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("0.9.12", "1.0.0")).toBeLessThan(0);
    expect(() => compareVersions("1.0", "1.0.0")).toThrow();
  });

  it("reads the lowest supported version from Settings, 1.0.0 by default", () => {
    expect(minVersionFrom({ min_android_version: "1.2.0" })).toBe("1.2.0");
    expect(minVersionFrom({ min_android_version: "latest" })).toBe("1.0.0");
    expect(minVersionFrom(null)).toBe("1.0.0");
  });

  it("accepts what the app sends and nothing looser", () => {
    expect(registerSchema.safeParse({ installId, appVersion: "1.0.0" }).success).toBe(true);
    expect(
      registerSchema.safeParse({
        installId,
        appVersion: "1.0.0",
        name: " Galaxy ",
        pushToken: "abc:DEF_123-xyz-0123456789",
      }).data,
    ).toMatchObject({ name: "Galaxy" });
    for (const bad of [
      { installId: "short", appVersion: "1.0.0" },
      { installId, appVersion: "1.0" },
      { installId, appVersion: "1.0.0", name: "x".repeat(61) },
      { installId, appVersion: "1.0.0", pushToken: "has spaces in it, not a token" },
    ]) {
      expect(registerSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("stores only a SHA-256 hash of the install secret", () => {
    const hash = installHash(installId);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(installId);
    expect(installHash(installId)).toBe(hash);
  });

  it("turns database refusals into answers the app can act on", () => {
    expect(registerError({ code: "28000", message: "m" })).toMatchObject({
      status: 403,
      code: "needs_code",
    });
    expect(registerError({ code: "55000", message: "m" })).toMatchObject({
      status: 410,
      code: "removed",
    });
    expect(registerError({ code: "23514", message: "m" }).status).toBe(409);
    expect(registerError({ message: "internal detail" })).toEqual({
      status: 500,
      code: "failed",
      message: "The phone could not be saved.",
    });
  });

  it("uses the approved notification defaults until someone chooses", () => {
    expect(prefsFrom(null)).toEqual(DEFAULT_PREFS);
    expect(DEFAULT_PREFS).toEqual({
      new_leads: true,
      payments: true,
      systems: true,
      daily_summary: false,
    });
    expect(prefsFrom({ payments: false, daily_summary: true })).toMatchObject({
      payments: false,
      daily_summary: true,
      new_leads: true,
    });
  });

  it("recognises only the app's own header", () => {
    expect(fromApp(new Headers({ "x-corex-app": "android" }))).toBe(true);
    expect(fromApp(new Headers({ "x-corex-app": "ios" }))).toBe(false);
    expect(fromApp(new Headers())).toBe(false);
  });
});
