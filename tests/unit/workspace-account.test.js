import { describe, expect, it } from "vitest";
import { accountPathForAccess } from "../../src/shared/utils/appPaths.js";
import { activitySummary, buildActivityWeeks } from "../../src/lib/usage/accountActivity.js";

describe("Workspace account routing", () => {
  it("opens account data inside the workspace layout", () => {
    expect(accountPathForAccess({ canWorkspace: true, isAdmin: false })).toBe("/workspace/account");
    expect(accountPathForAccess({ canWorkspace: true, isAdmin: true })).toBe("/dashboard/account");
    expect(accountPathForAccess({ canWorkspace: false, isAdmin: false })).toBe("/account");
  });
});

describe("Account activity heatmap", () => {
  it("summarizes streak, averages and total spend from daily buckets", () => {
    const days = [
      { date: "2026-12-30", cost: 0.1 },
      { date: "2026-12-31", cost: 0.2 },
      { date: "2027-01-01", cost: 0.3 },
    ];
    const summary = activitySummary(days, new Date("2027-01-01T12:00:00.000Z"));
    expect(summary.streak).toBe(3);
    expect(summary.total).toBeCloseTo(0.6);
    expect(summary.avgDay).toBeCloseTo(0.2);
  });

  it("builds a year of weeks ending on the given day", () => {
    const weeks = buildActivityWeeks(
      [{ date: "2027-01-01", cost: 0.26 }],
      new Date("2027-01-01T12:00:00.000Z"),
    );
    expect(weeks.length).toBeGreaterThan(50);
    const lastDay = weeks.at(-1).at(-1);
    expect(lastDay.date).toBe("2027-01-01");
    expect(lastDay.cost).toBe(0.26);
  });
});
