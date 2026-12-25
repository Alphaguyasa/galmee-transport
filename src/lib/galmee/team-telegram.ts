/**
 * Galmee kit: the owner's view of who in the business has Telegram connected.
 * Owners and managers see every staff and owner connection of their business
 * (the database lets them read and revoke those); this groups them per person.
 *
 * Self-contained like the rest of src/lib/galmee: other apps copy it unchanged.
 */

export type TeamLinkRow = { id: string; userId: string | null; kind: string; lang: string; createdAt: string };
export type TeamProfile = { userId: string; name: string; role: string; active: boolean };

export type TeamMember = {
  userId: string;
  name: string;
  role: string;
  /** Left the business (deactivated) but a phone still gets its messages: disconnect it. */
  inactive: boolean;
  links: { id: string; kind: "owner" | "staff"; lang: string; createdAt: string }[];
};

/**
 * Connections of everyone except the viewer, grouped per person, people who
 * left first (they need action), then by name. Customer connections and rows
 * without a person are left out; a person missing from the profiles list (for
 * example removed from the business) shows as inactive with an empty name.
 */
export function groupTeamLinks(rows: TeamLinkRow[], profiles: TeamProfile[], viewerId: string): TeamMember[] {
  const byId = new Map(profiles.map((p) => [p.userId, p]));
  const people = new Map<string, TeamMember>();
  for (const r of rows) {
    if (!r.userId || r.userId === viewerId) continue;
    if (r.kind !== "owner" && r.kind !== "staff") continue;
    let m = people.get(r.userId);
    if (!m) {
      const p = byId.get(r.userId);
      m = { userId: r.userId, name: p?.name.trim() ?? "", role: p?.role ?? "", inactive: !p || !p.active, links: [] };
      people.set(r.userId, m);
    }
    m.links.push({ id: r.id, kind: r.kind, lang: r.lang, createdAt: r.createdAt });
  }
  for (const m of people.values()) m.links.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...people.values()].sort(
    (a, b) => Number(b.inactive) - Number(a.inactive) || a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId),
  );
}
