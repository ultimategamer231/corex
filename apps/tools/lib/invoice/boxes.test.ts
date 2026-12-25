import { beforeAll, describe, expect, it } from "vitest";
import { invoiceLookList, invoiceTitles } from "@/content/invoices";
import { fontsFromDisk } from "../draw/testing";
import { letterReport } from "../draw/text";
import { boxesOf, boxOf, putTitleBack, setBox } from "./boxes";
import { type Paper, readPaper } from "./draft";
import { paperDraw } from "./looks";
import { usualInvoice, usualReceipt } from "./samples";
import { hasTwin, troublesOf } from "./troubles";

beforeAll(fontsFromDisk);

const invoice: Paper = {
  ...usualInvoice,
  business: { ...usualInvoice.business, taxNumber: "TIN 500 0118" },
  content: {
    ...usualInvoice.content,
    tax: { name: "Goods tax", rate: "10" },
    lines: [{ name: "Order number", value: "A-118" }],
  },
};
const receipt: Paper = {
  ...usualReceipt,
  content: { ...usualReceipt.content, invoice: null, left: "12.00", lines: invoice.content.lines },
};
const drawn = (paper: Paper) =>
  paperDraw(
    paper,
    null,
    true,
  )(letterReport()).flatMap((page) =>
    page.items.flatMap((item) => (item.kind === "text" ? [item] : [])),
  );

describe("the box behind every text (TOOL-18)", () => {
  it("opens for every amount a person typed; only what is counted stays fixed", () => {
    for (const look of invoiceLookList) {
      const of = (paper: Paper) =>
        new Set(drawn({ ...paper, style: { ...paper.style, look } } as Paper).map((w) => w.from));
      const inMoney = {
        ...invoice,
        content: { ...invoice.content, discount: { kind: "amount", value: "35" } },
      } as Paper;
      for (const name of ["delivery", "deposit", "discount"])
        expect(of(inMoney).has(name), `${look} ${name}`).toBe(true);
      expect(of(receipt).has("amount"), `${look} amount`).toBe(true);
    }
  });

  it("opens for every text of every look, and a new value stands on the paper", () => {
    for (const look of invoiceLookList)
      for (const two of [false, true])
        for (const plain of [invoice, receipt]) {
          const paper = { ...plain, style: { ...plain.style, look, two } } as Paper;
          const names = new Set(drawn(paper).map((word) => word.from));
          for (const name of names) {
            if (name.startsWith("fixed:")) continue;
            const box = boxOf(paper, name);
            if (!box) throw new Error(`${look}: no box for ${name}`);
            expect(box.value, name).not.toBe("");
            const typed = box.type === "date" ? "2031-05-17" : box.type === "number" ? "77" : "Ze";
            const changed = setBox(paper, name, typed);
            expect(boxOf(changed, name)?.value, name).toBe(typed);
            const shown = drawn(changed)
              .filter((word) => word.from === name)
              .map((word) => word.text)
              .join(" ");
            expect(shown, `${look} ${name}`).toContain(box.type === "date" ? "17 May 2031" : typed);
            // What is changed there can also be saved.
            expect(readPaper(changed)).toEqual(changed);
          }
        }
  });

  it("puts a title back, and lists the ones that were emptied", () => {
    const empty = setBox(setBox(invoice, "title:quantity", ""), "title:signature", "");
    const list = boxesOf(
      empty,
      drawn(empty).map((word) => word.from),
    );
    expect(list.find((box) => box.name === "title:quantity")).toMatchObject({
      value: "",
      title: "Quantity",
    });
    // A title of the receipt has no place in the list of an invoice.
    expect(list.find((box) => box.name === "title:signature")).toBeUndefined();
    expect(new Set(list.map((box) => box.name)).size).toBe(list.length);
    const back = putTitleBack(empty, "title:quantity");
    expect(boxOf(back, "title:quantity")?.value).toBe(invoiceTitles.quantity);
    expect(boxOf(back, "title:signature")?.value).toBe("");
  });

  it("knows no box with a made-up name, and never types more than fits", () => {
    for (const name of ["", "fixed:sum", "title:toString", "item:9:name", "item:0:toString", "x"])
      for (const paper of [invoice, receipt]) {
        expect(boxOf(paper, name)).toBeNull();
        expect(setBox(paper, name, "x")).toBe(paper);
      }
    expect(boxOf(receipt, "item:0:name")).toBeNull();
    const long = setBox(invoice, "number", "9".repeat(99));
    expect(long.content.number).toHaveLength(24);
    expect(readPaper(long)).toEqual(long);
  });
});

describe("what must be put right (TOOL-07)", () => {
  const boxes = (paper: Paper) => Object.fromEntries(troublesOf(paper).boxes);
  it("names the box and what to do", () => {
    expect(boxes(invoice)).toEqual({});
    expect(boxes(receipt)).toEqual({});
    expect(boxes(setBox(invoice, "item:1:price", "12,50"))).toEqual({
      "item:1:price": "Type an amount, such as 12.50 or 1,250.",
    });
    expect(boxes(setBox(invoice, "item:0:quantity", "0"))).toEqual({
      "item:0:quantity": "Type how many, or remove this item.",
    });
    expect(boxes(setBox(setBox(receipt, "amount", ""), "business:name", " "))).toEqual({
      "business:name": "Type the name of your business.",
      amount: "Type how much you received.",
    });
    const none = { ...invoice, content: { ...invoice.content, items: [] } } as Paper;
    expect(boxes(none)).toEqual({
      "item:0:name": "Add at least one item, with a name and a price.",
    });
  });

  it("tells an empty box from a wrong one", () => {
    const { empty } = troublesOf(setBox(setBox(invoice, "item:0:price", ""), "tax", "ten"));
    expect([...empty]).toEqual(["item:0:price"]);
  });

  it("notices a number that is used twice, but not by the paper itself", () => {
    const other = { ...invoice, id: "sample-0002" };
    expect(hasTwin(invoice, [invoice])).toBe(false);
    expect(hasTwin(other, [invoice])).toBe(true);
    expect(
      hasTwin({ ...receipt, content: { ...receipt.content, number: "0024" } } as Paper, [invoice]),
    ).toBe(false);
    expect(hasTwin(setBox(other, "number", ""), [setBox(invoice, "number", "")])).toBe(false);
  });
});
