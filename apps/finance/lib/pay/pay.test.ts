// @vitest-environment node
// The file for the bank, and the place for a payment company (FIN-48, FIN-50, FIN-62).
import { readXlsx } from "@corex/core/xlsx-read";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seal, unseal } from "../bank/seal";
import type { FinanceDb } from "../supabase";
import { payCompanies, paySeal, PayTrouble, tellCompany } from "./company";
import { payFile, type Transfer } from "./file";
import { payColumn, type PayFormat, USUAL_FORMAT } from "./format";

const ITEM = "0b8b2a3e-4a55-4f53-9d53-111111111111";
const transfer = (o: Partial<Transfer> = {}): Transfer => ({
  item_id: ITEM,
  line_no: 1,
  name: "Rice House",
  kind: "bank",
  company: "LBDI",
  branch: null,
  holder: "Rice House Inc",
  number: "0012345",
  amount_minor: 125_050,
  currency: "USD",
  reference: "RUN-7-1",
  ...o,
});
const run = { name: "Payment run 7", day: "2027-01-15" };
const csv = (list: Transfer[], format: Partial<PayFormat> = {}) =>
  payFile(list, { ...USUAL_FORMAT, kind: "csv", ...format }, run).body;

describe("the file for the bank", () => {
  it("has the columns of the client, in their order, with amounts every bank reads", () => {
    expect(
      csv([transfer(), transfer({ number: "077", amount_minor: 5, currency: "LRD" })], {
        separator: ";",
        columns: [
          { field: "line", title: "No", text: "" },
          { field: "number", title: "Beneficiary", text: "" },
          { field: "amount", title: "", text: "" },
          { field: "text", title: "Code", text: "SAL" },
          { field: "day", title: "Value date", text: "" },
        ],
      }),
    ).toBe(
      "No;Beneficiary;Amount;Code;Value date\r\n1;0012345;1250.50;SAL;2027-01-15\r\n2;077;0.05;SAL;2027-01-15\r\n",
    );
    expect(
      csv([transfer({ amount_minor: 1500, currency: "JPY" })], {
        with_titles: false,
        columns: [{ field: "amount", title: "", text: "" }],
      }),
    ).toBe("1500\r\n");
  });

  it("no name works as a formula or breaks a line", () => {
    const text = csv([
      transfer({ holder: '=HYPERLINK("x")', number: "+231 77 000 000", company: 'A, "B"\nC' }),
    ]);
    const [, line = ""] = String(text).split("\r\n");
    expect(line).toBe(`"'=HYPERLINK(""x"")",+231 77 000 000,"A, ""B"" C",,1250.50,USD,RUN-7-1`);
    for (const title of ["=1", "@a", "+1", "-1"])
      expect(payColumn.safeParse({ field: "text", title }).success).toBe(false);
    expect(payColumn.safeParse({ field: "password" }).success).toBe(false);
  });

  it("in Excel the number of an account is text, so no zero is lost", () => {
    const { body, extension } = payFile([transfer()], USUAL_FORMAT, run);
    expect(extension).toBe("xlsx");
    const [titles, row] = readXlsx(Buffer.from(body)).map((r) => r.cells);
    expect(titles).toEqual([
      "Name on the account",
      "Account or phone number",
      "Bank or company",
      "Branch or bank code",
      "Amount",
      "Currency",
      "Reference",
    ]);
    expect(row).toEqual(["Rice House Inc", "0012345", "LBDI", "", "1250.5", "USD", "RUN-7-1"]);
  });
});

describe("a payment company", () => {
  const KEY = "sk-very-secret-key-of-a-company";
  const ACCOUNT = "0b8b2a3e-4a55-4f53-9d53-222222222222";
  const asked: { url: string; init: RequestInit }[] = [];
  let said: unknown;
  const admin = (company = "pretend", cipher = seal(KEY, paySeal(ACCOUNT))) => {
    const calls: [string, unknown][] = [];
    return {
      calls,
      rpc: (name: string, args: unknown) => {
        calls.push([name, args]);
        const answer = Promise.resolve({ data: null, error: null });
        return name === "payment_connection_of"
          ? { maybeSingle: () => Promise.resolve({ data: { company, cipher } }) }
          : answer;
      },
    };
  };
  const person = (error: unknown = null) => ({
    rpc: () => Promise.resolve(error ? { data: null, error } : { data: [transfer()], error: null }),
  });
  const tell = (a = admin(), p = person()) =>
    tellCompany(p as unknown as FinanceDb, a as unknown as FinanceDb, {
      id: "run",
      account_id: ACCOUNT,
    });

  beforeEach(() => {
    vi.stubEnv("BANK_KEYS_SECRET", "a".repeat(40));
    vi.stubEnv("PAY_PRETEND_URL", "http://localhost:4998");
    asked.length = 0;
    said = { transfers: [{ id: ITEM, state: "paid", reference: "PC-1" }] };
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      asked.push({ url, init });
      return Promise.resolve(Response.json(said));
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("there is none in a demo, without the setting, or at an address that is not this computer", () => {
    expect(payCompanies().map((c) => c.id)).toEqual(["pretend"]);
    for (const [name, value] of [
      ["DEMO_MODE", "true"],
      ["BANK_KEYS_SECRET", ""],
      ["PAY_PRETEND_URL", "https://example.com"],
      ["PAY_PRETEND_URL", "http://localhost.example.com:80"],
    ] as const) {
      vi.stubEnv(name, value);
      expect(payCompanies(), `${name} ${value}`).toEqual([]);
      vi.stubEnv(
        name,
        {
          DEMO_MODE: "",
          BANK_KEYS_SECRET: "a".repeat(40),
          PAY_PRETEND_URL: "http://localhost:4998",
        }[name],
      );
    }
  });

  it("each transfer goes out with its own id, and the answer is written down by the server", async () => {
    const a = admin();
    expect(await tell(a)).toEqual([{ id: ITEM, state: "paid", reference: "PC-1", reason: null }]);
    const sent = JSON.parse(String(asked[0]?.init.body)) as { transfers: { id: string }[] };
    expect(sent.transfers.map((t) => t.id)).toEqual([ITEM]);
    expect(a.calls.at(-1)).toEqual([
      "company_answered",
      { p_run_id: "run", p_answers: [{ id: ITEM, paid: true, reference: "PC-1", reason: null }] },
    ]);
  });

  it("answers about other transfers do not count, and without an answer nothing is written down", async () => {
    said = { transfers: [{ id: "0b8b2a3e-4a55-4f53-9d53-999999999999", state: "paid" }] };
    const a = admin();
    expect(await tell(a)).toEqual([]);
    expect(a.calls.map(([name]) => name)).toEqual(["payment_connection_of"]);
    said = { transfers: [{ id: ITEM, state: "sent" }] };
    const b = admin();
    expect(await tell(b)).toHaveLength(1);
    expect(b.calls).toHaveLength(1);
  });

  it("the key stays on the server, and in no message", async () => {
    expect(unseal(seal(KEY, paySeal(ACCOUNT)), ACCOUNT)).toBeNull();
    for (const answer of [{ error: KEY }, { transfers: [{ id: ITEM, state: "stolen" }] }]) {
      said = answer;
      const error = await tell().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(PayTrouble);
      expect(JSON.stringify(error) + String(error)).not.toContain(KEY);
    }
    // A wrong key, a company that is not there, or no approval: nobody is asked.
    asked.length = 0;
    await expect(tell(admin("pretend", seal(KEY, ACCOUNT)))).rejects.toThrow(PayTrouble);
    await expect(tell(admin("real"))).rejects.toThrow(PayTrouble);
    await expect(
      tell(
        admin(),
        person({ code: "23514", message: "Only an approved payment run can be paid." }),
      ),
    ).rejects.toThrow();
    expect(asked).toHaveLength(0);
  });
});
