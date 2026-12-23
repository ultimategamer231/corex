import { demoNamed } from "@corex/product/demo";

/** The Clinic demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed("clinic");
