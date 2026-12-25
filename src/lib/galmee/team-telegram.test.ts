import { describe, expect, it } from "vitest";
import { groupTeamLinks, type TeamLinkRow, type TeamProfile } from "./team-telegram";

const profiles: TeamProfile[] = [
  { userId: "me", name: "Owner Me", role: "owner", active: true },
  { userId: "s1", name: "Tigist", role: "staff", active: true },
  { userId: "s2", name: "Abel", role: "staff", active: false },
  { userId: "m1", name: "Bontu", role: "manager", active: true },
];

const rows: TeamLinkRow[] = [
  { id: "l1", userId: "me", kind: "owner", lang: "am", createdAt: "2026-12-01T08:00:00Z" },
  { id: "l2", userId: "s1", kind: "staff", lang: "am", createdAt: "2026-12-02T08:00:00Z" },
  { id: "l3", userId: "s1", kind: "staff", lang: "om", createdAt: "2026-12-05T08:00:00Z" },
  { id: "l4", userId: "s2", kind: "staff", lang: "en", createdAt: "2026-11-20T08:00:00Z" },
  { id: "l5", userId: "m1", kind: "owner", lang: "om", createdAt: "2026-11-25T08:00:00Z" },
  { id: "l6", userId: null, kind: "customer", lang: "am", createdAt: "2026-11-25T08:00:00Z" },
  { id: "l7", userId: "gone", kind: "staff", lang: "am", createdAt: "2026-11-01T08:00:00Z" },
];

describe("groupTeamLinks", () => {
  const team = groupTeamLinks(rows, profiles, "me");

  it("leaves out the viewer and customer connections", () => {
    expect(team.map((m) => m.userId)).not.toContain("me");
    expect(team.flatMap((m) => m.links.map((l) => l.id))).not.toContain("l6");
  });

  it("puts people who left first, then by name", () => {
    expect(team.map((m) => m.userId)).toEqual(["gone", "s2", "m1", "s1"]);
    expect(team[0]).toMatchObject({ name: "", inactive: true });
    expect(team[1]).toMatchObject({ name: "Abel", inactive: true });
  });

  it("groups each person's phones, newest first", () => {
    const tigist = team.find((m) => m.userId === "s1")!;
    expect(tigist).toMatchObject({ name: "Tigist", role: "staff", inactive: false });
    expect(tigist.links.map((l) => l.id)).toEqual(["l3", "l2"]);
  });

  it("is empty when only the viewer is connected", () => {
    expect(groupTeamLinks([rows[0]], profiles, "me")).toEqual([]);
  });
});
