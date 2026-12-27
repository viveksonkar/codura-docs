import { describe, expect, it } from "vitest";
import { lowestFirst } from "./features/platform/PlatformBilling";
import { groupQuestions } from "./pages/overview";

describe("groupQuestions", () => {
  it("counts repeats whatever their case or spacing, keeping the newest first", () => {
    const rows = [{ question: "Opening hours?", id: 3 }, { question: "Refunds?", id: 2 }, { question: " opening HOURS? ", id: 1 }];
    expect(groupQuestions(rows)).toEqual([{ question: "Opening hours?", id: 3, times: 2 }, { question: "Refunds?", id: 2, times: 1 }]);
  });
});

describe("lowestFirst", () => {
  it("puts the worst margin first and Tenants without revenue last, without changing the input", () => {
    const rows = [{ t: "a", margin_pct: null }, { t: "b", margin_pct: 90 }, { t: "c", margin_pct: -5 }, { t: "d", margin_pct: null }];
    expect(lowestFirst(rows).map((r) => r.t)).toEqual(["c", "b", "a", "d"]);
    expect(rows[0]!.t).toBe("a");
  });
});
