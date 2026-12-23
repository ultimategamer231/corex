import { describe, expect, it } from "vitest";
import { parentMessages, whatsappLink, whatsappNumber } from "./whatsapp";

describe("whatsapp", () => {
  it("adds Liberia's code to local numbers and keeps other countries'", () => {
    expect(whatsappNumber("0770 111 222")).toBe("231770111222");
    expect(whatsappNumber("770111222")).toBe("231770111222");
    expect(whatsappNumber("+231 770 111 222")).toBe("231770111222");
    expect(whatsappNumber("231770111222")).toBe("231770111222");
    expect(whatsappNumber("001 612 555 0100")).toBe("16125550100");
    expect(whatsappNumber("+1 (612) 555-0100")).toBe("16125550100");
    expect(whatsappNumber("12345")).toBeNull();
    expect(whatsappNumber(null)).toBeNull();
  });

  it("keeps the text inside the link", () => {
    const link = new URL(whatsappLink("231770111222", "Fees & more?\n#1"));
    expect(link.origin).toBe("https://wa.me");
    expect(link.searchParams.get("text")).toBe("Fees & more?\n#1");
    expect([...link.searchParams.keys()]).toEqual(["text"]);
  });

  it("offers only what the member may talk about", () => {
    const base = {
      greeting: "Good morning",
      guardian: "Comfort Doe",
      school: "CIS",
      student: "Kebeh",
    };
    expect(parentMessages({ ...base, owes: null, results: true }).map((m) => m.key)).toEqual([
      "results",
      "own",
    ]);
    expect(parentMessages({ ...base, owes: "US$75.00" })[0]?.text).toContain(
      "US$75.00 left to pay",
    );
  });
});
