import { corexVitest } from "@corex/config/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

export default mergeConfig(
  corexVitest({ environment: "jsdom" }),
  // Drawing and reading hundreds of pages takes all a machine has. Two at a time leaves room for
  // the tests of the other apps, which run beside these on GitHub.
  defineConfig({ test: { maxWorkers: 2 } }),
);
