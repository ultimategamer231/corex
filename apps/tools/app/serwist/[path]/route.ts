import { createSerwistRoute } from "@serwist/turbopack";

// Serves the service worker built from app/sw.ts.
export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: "app/sw.ts",
    useNativeEsbuild: true,
    // Nothing is loaded ahead: a phone keeps only the tools its owner opened (TOOL-02).
    globPatterns: [],
    additionalPrecacheEntries: [
      { url: "/~offline", revision: process.env.VERCEL_GIT_COMMIT_SHA ?? crypto.randomUUID() },
    ],
  },
);
