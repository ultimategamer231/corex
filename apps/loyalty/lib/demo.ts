import { demoNamed } from "@corex/product/demo";

/** The Loyalty demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed("loyalty");
