import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { FreeTools } from "./free-tools";

it("shows nothing before Corex Tools is online, then a link to each tool", () => {
  const { container, rerender } = render(<FreeTools live={false} />);
  expect(container).toBeEmptyDOMElement();
  rerender(<FreeTools live />);
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
    "https://tools.corexlr.com",
    "https://tools.corexlr.com/invoices",
    "https://tools.corexlr.com/cv",
    "https://tools.corexlr.com/qr",
    "https://tools.corexlr.com/pdf",
  ]);
});
