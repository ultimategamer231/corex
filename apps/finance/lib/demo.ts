import { demoNamed } from "@corex/product/demo";
import { cookies } from "next/headers";
import { cache } from "react";

/** The Finance demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed("finance");

export const PACKAGES = ["basic", "business", "ngo"] as const;
export type PackageName = (typeof PACKAGES)[number];
export const isPackage = (value: unknown): value is PackageName =>
  PACKAGES.some((p) => p === value);

/** What a visitor of the demo chose to look at. It changes their own screen and nothing else. */
export const PACKAGE_COOKIE = "finance-package";

/** The package a visitor looks at: Business until they choose another. Null outside the demo. */
export const visitorPackage = cache(async (): Promise<PackageName | null> => {
  if (!demoInstance()) return null;
  const chosen = (await cookies()).get(PACKAGE_COOKIE)?.value;
  return isPackage(chosen) ? chosen : "business";
});
