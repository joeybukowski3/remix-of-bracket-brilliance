import { describe, expect, it } from "vitest";
import { getOffseasonSlateLabel } from "./MlbOffseasonNotice";

describe("getOffseasonSlateLabel", () => {
  it("names the last slate during the offseason", () => {
    expect(getOffseasonSlateLabel("2026-10-28", new Date("2026-12-21T12:00:00Z"))).toBe("October 28, 2026");
  });

  it("stays hidden for current slates, in-season outages and bad dates", () => {
    expect(getOffseasonSlateLabel("2026-10-28", new Date("2026-11-01T12:00:00Z"))).toBeNull();
    expect(getOffseasonSlateLabel("2027-06-01", new Date("2027-06-20T12:00:00Z"))).toBeNull();
    expect(getOffseasonSlateLabel(undefined, new Date("2026-12-21T12:00:00Z"))).toBeNull();
  });
});
