import { demoNamed } from "@corex/product/demo";

/** The Finance demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed("finance");
