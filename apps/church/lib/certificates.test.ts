import { describe, expect, it } from "vitest";
import { type Certificate, paper } from "./certificates";

const base: Certificate = {
  id: "1",
  branch_id: "b",
  kind: "baptism",
  number: "BAP-2026-0021",
  member_id: null,
  partner_id: null,
  name: "Fatu Kamara",
  partner: null,
  parents: null,
  held_on: "2026-12-06",
  place: "ELWA beach, Paynesville",
  done_by: "Pastor Emmanuel Sumo",
  status: "signed",
  version: 1,
  code: "c",
  church: "Corex Community Church",
  signer: "Emmanuel Sumo",
  preparer: "Comfort Johnson",
  signed_at: null,
  reason: null,
  cancelled_by: null,
  cancelled_at: null,
  created_at: "2026-12-07",
};

describe("the words on a certificate (CHU-18)", () => {
  it("say what happened, when, where and by whom", () => {
    expect(paper(base)).toMatchObject({
      title: "Certificate of Baptism",
      name: "Fatu Kamara",
      sentence:
        "was baptized in the name of the Father, and of the Son, and of the Holy Ghost, on 6 December 2026 at ELWA beach, Paynesville, by Pastor Emmanuel Sumo.",
    });
    expect(paper({ ...base, place: null }).sentence).toContain("6 December 2026, by Pastor");
  });

  it("fit each kind", () => {
    const wedding = paper({ ...base, kind: "marriage", name: "Moses", partner: "Comfort" });
    expect(wedding.name).toBe("Moses and Comfort");
    expect(wedding.sentence).toMatch(/^were joined together/);
    expect(
      paper({ ...base, kind: "dedication", parents: "Moses and Comfort Dennis" }).sentence,
    ).toMatch(/^child of Moses and Comfort Dennis, was dedicated to the Lord/);
    expect(paper({ ...base, kind: "membership" }).sentence).toMatch(/^was received as a member/);
  });

  it("leave out the second signature when a pastor wrote it alone", () => {
    expect(paper({ ...base, preparer: null }).signatures).toHaveLength(1);
  });
});
