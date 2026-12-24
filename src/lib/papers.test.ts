import { describe, expect, it } from "vitest";
import { daysLeft, paperFits, paperState, toRenew, withoutPapers } from "./papers";

const today = "2026-12-24";

describe("paperState", () => {
  it("is good through its last day and reminds a month before", () => {
    expect(["2026-12-23", "2026-12-24", "2027-01-23", "2027-01-24"].map((d) => paperState(d, today))).toEqual(["expired", "soon", "soon", "ok"]);
    expect(daysLeft("2026-12-20", today)).toBe(-4);
  });
});

describe("toRenew", () => {
  it("lists the soonest first and leaves out what is good or not used any more", () => {
    const p = (id: string, expiresOn: string, holderActive = true) => ({ id, expiresOn, holderActive });
    expect(toRenew([p("soon", "2027-01-10"), p("over", "2026-11-01"), p("fine", "2027-12-01"), p("sold", "2026-01-01", false)], today).map((x) => x.id)).toEqual(["over", "soon"]);
  });
});

describe("withoutPapers", () => {
  it("names who is in use and has nothing written down", () => {
    const h = (id: string, active = true) => ({ id, active });
    expect(withoutPapers([h("a"), h("b"), h("c", false)], [{ holderId: "a" }]).map((x) => x.id)).toEqual(["b"]);
  });
});

describe("paperFits", () => {
  it("keeps bus papers on buses and licences on drivers", () => {
    expect(paperFits("vehicle", "insurance", "")).toBeNull();
    expect(paperFits("driver", "licence", "")).toBeNull();
    expect(paperFits("vehicle", "licence", "")).toBe("paper_kind");
    expect(paperFits("driver", "permit", "")).toBe("paper_kind");
    expect(paperFits("driver", "other", " ")).toBe("paper_name");
    expect(paperFits("driver", "other", "Health card")).toBeNull();
  });
});
