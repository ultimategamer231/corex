// @vitest-environment node
import { describe, expect, it } from "vitest";
import { goodWord, lockWithWord, openWithWord } from "./opening";
import { keyFrom, seal, unseal } from "./store";

const raw = crypto.getRandomValues(new Uint8Array(32));

describe("the lock of the copy (FIN-86)", () => {
  it("opens with the word, written in any way a keyboard writes it, and with no other", async () => {
    const wrap = await lockWithWord(raw, "password", "café in Buchanan", 1000);
    expect(await openWithWord(wrap, "cafe\u0301 in Buchanan")).toEqual(raw);
    expect(await openWithWord(wrap, "cafe in Buchanan")).toBeNull();
    // Nothing that is kept can be compared between two people with the same word.
    const other = await lockWithWord(raw, "password", "café in Buchanan", 1000);
    expect(Buffer.from(other.sealed.data)).not.toEqual(Buffer.from(wrap.sealed.data));
  });
  it("takes no word that is tried first", () => {
    for (const pin of ["12345", "1234567", "12345a", "111111", "123456", "654321", "567890"])
      expect(goodWord("pin", pin)).toBe(false);
    expect(goodWord("pin", "482913")).toBe(true);
    expect(goodWord("password", "short pass")).toBe(false);
    expect(goodWord("password", "seven green mangoes")).toBe(true);
  });
  it("keeps a piece from standing in the place of another one", async () => {
    const key = await keyFrom(raw);
    const piece = await seal(key, "work:a", { amount: 5 });
    expect(await unseal(key, "work:a", piece)).toEqual({ amount: 5 });
    await expect(unseal(key, "work:b", piece)).rejects.toThrow();
  });
});
