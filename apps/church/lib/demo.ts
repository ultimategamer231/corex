import { demoNamed } from "@corex/product/demo";

/** The Church demo, or null outside DEMO_MODE. */
export const demoInstance = () => demoNamed("church");

/** Every visitor opens the page of the same sample member: the office sees the last few. */
export const fewPhones = <T>(phones: T[]): T[] => (demoInstance() ? phones.slice(-3) : phones);
