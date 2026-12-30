import { describe, expect, it } from "vitest";
import { oldestFirst } from "@/components/selling/pay-form";
import { linesFor, type TypedLine } from "./sale-schema";

const line = (change: Partial<TypedLine>): TypedLine => ({
  item: null,
  description: "Rice",
  quantity: "1",
  price: "12.50",
  discount: "",
  tax: null,
  account: null,
  note: "",
  ...change,
});
const wrong = (change: Partial<TypedLine>) => linesFor([line({}), line(change)], "USD", "LR");

describe("the lines somebody typed", () => {
  it("become amounts in the smallest unit, as people write them", () => {
    expect(
      linesFor([line({ quantity: "1,000.5", price: "1,250.75", discount: "2.5" })], "USD", "LR"),
    ).toEqual({
      lines: [
        expect.objectContaining({
          description: "Rice",
          quantity: "1000.5",
          price: 125_075,
          discount: "2.5",
        }),
      ],
    });
    // A currency without cents.
    expect(linesFor([line({ price: "1500" })], "XOF", "SN")).toEqual({
      lines: [expect.objectContaining({ price: 1500 })],
    });
  });

  it("leaves out a line nobody filled in", () => {
    expect(linesFor([line({}), line({ description: " ", price: "" })], "USD", "LR")).toEqual({
      lines: [expect.objectContaining({ description: "Rice" })],
    });
  });

  it("says which line is wrong, and what", () => {
    expect(wrong({ description: "" })).toEqual({ wrong: "Line 2: write what it is" });
    for (const quantity of ["", "0", "two", "-1"])
      expect(wrong({ quantity })).toEqual({ wrong: "Line 2: enter a quantity like 2 or 1.5" });
    expect(wrong({ price: "a lot" })).toEqual({ wrong: "Line 2: enter a price like 12.50" });
    for (const discount of ["101", "half"])
      expect(wrong({ discount })).toEqual({
        wrong: "Line 2: enter a discount between 0 and 100",
      });
  });
});

describe("money for several invoices", () => {
  const invoices = [500, 300, 200].map((open, i) => ({
    id: `i${i}`,
    name: `INV-${i}`,
    currency: "USD",
    open,
    due: "",
    late: false,
  }));
  it("pays them in their order until nothing is left (FIN-20)", () => {
    expect(oldestFirst(invoices, 0, String)).toEqual({});
    expect(oldestFirst(invoices, 600, String)).toEqual({ i0: "500", i1: "100" });
    expect(oldestFirst(invoices, 5_000, String)).toEqual({ i0: "500", i1: "300", i2: "200" });
  });
});
