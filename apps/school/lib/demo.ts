import { demoNamed } from "@corex/product/demo";
import { currentEdition } from "./env";

/** This edition's public demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed(currentEdition());
