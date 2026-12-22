import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GlobalSearch } from "./global-search";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const props = {
  search: async () => [],
  groups: [["leads", "Leads"]] as const,
  description: "Find leads.",
  placeholder: "Search",
};

afterEach(() => window.history.replaceState(null, "", "/"));

describe("GlobalSearch", () => {
  it("opens for a page address ending in #search and removes the hash", () => {
    window.history.replaceState(null, "", "/#search");
    render(<GlobalSearch {...props} />);
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument();
    expect(window.location.hash).toBe("");
  });

  it("stays closed otherwise, and opens when the hash changes to #search", () => {
    window.history.replaceState(null, "", "/#attention-h");
    render(<GlobalSearch {...props} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    act(() => {
      window.history.replaceState(null, "", "/#search");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("dialog", { name: "Search" })).toBeInTheDocument();
  });
});
