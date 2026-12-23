import { type ProductEnv, productEnv } from "@corex/product/env";

export type Edition = "college" | "highschool";

export type SchoolEnv = ProductEnv & { edition: Edition };

/** EDITION, read at request time so one build serves both editions. */
export function currentEdition(): Edition {
  return process.env.EDITION === "highschool" ? "highschool" : "college";
}

/** This instance's settings, with the School edition. */
export function schoolEnv(): SchoolEnv {
  return { ...productEnv(), edition: currentEdition() };
}
