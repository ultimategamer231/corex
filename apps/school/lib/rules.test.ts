import { describe, expect, it, vi } from "vitest";
import { roleLabel } from "./roles";
import { schoolRules } from "./rules";

vi.mock("./org", () => ({ getSettings: vi.fn() }));

describe("school rules", () => {
  it("are off unless the setting is exactly true, like in the database", () => {
    for (const value of [undefined, false, "true", 1, null]) {
      const rules = schoolRules({
        principal_approves_grades: value,
        finance_admin_only: value,
        payments_wait: value,
      });
      expect(rules.principalApproves).toBe(false);
      expect(rules.paymentsWait).toBe(false);
      expect(rules.gradeApprovers).toEqual(["super_admin", "registrar"]);
      expect(rules.moneyEditors).toEqual(["super_admin", "bursar"]);
    }
  });

  it("leave grades to the Principal and money to the Finance Admin when on", () => {
    const rules = schoolRules({
      principal_approves_grades: true,
      finance_admin_only: true,
      payments_wait: true,
    });
    expect(rules.gradeApprovers).toEqual(["principal"]);
    expect(rules.moneyEditors).toEqual(["bursar"]);
    expect(rules.paymentsWait).toBe(true);
  });
});

describe("role names", () => {
  it("differ between the editions for the same stored roles", () => {
    expect(roleLabel(["super_admin"], "college")).toBe("Super Admin");
    expect(roleLabel(["bursar"], "college")).toBe("Bursar");
    expect(roleLabel(["super_admin"], "highschool")).toBe("Admin");
    expect(roleLabel(["bursar", "principal"], "highschool")).toBe("Principal, Finance Admin");
  });
});
