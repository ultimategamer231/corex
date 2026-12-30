import { join } from "node:path";

// next.config.ts puts these files beside the pages that print (outputFileTracingIncludes).
const file = (name: string) => join(process.cwd(), "assets", "fonts", `${name}.woff`);
export const PAPER_FONTS = [
  { regular: file("IBMPlexSans-Regular"), strong: file("IBMPlexSans-SemiBold") },
  // Letters the first one does not have, such as in Yoruba, Hausa and Twi.
  { regular: file("Inter-more-Regular"), strong: file("Inter-more-SemiBold") },
];
