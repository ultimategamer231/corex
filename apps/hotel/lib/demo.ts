import { demoNamed } from "@corex/product/demo";

/** The Hotel demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed("hotel");
