import { describe, expect, it } from "vitest";
import { parseTicketSearch, splitFound, ticketFilter } from "./ticket-search";

describe("parseTicketSearch", () => {
  it("reads a code however it is typed", () => {
    expect(parseTicketSearch("a7k 2mp")?.code).toBe("A7K2MP");
    expect(parseTicketSearch("A7K-2MP")).toEqual({ code: "A7K2MP", digits: null, name: "A7K-2MP" });
  });
  it("finds the same phone in every form, and by its last digits", () => {
    for (const p of ["0911 610 001", "+251911610001", "251-911-610-001", "911610001"]) expect(parseTicketSearch(p)?.digits).toBe("911610001");
    expect(parseTicketSearch("0001")?.digits).toBe("0001");
    expect(parseTicketSearch("0911")?.digits).toBe("0911");
    expect(parseTicketSearch("0911610")?.digits).toBe("911610");
    expect(parseTicketSearch("1234")).toEqual({ code: null, digits: "1234", name: null });
    expect(parseTicketSearch("123")).toBeNull();
  });
  it("looks for both when a name or a number could be a code", () => {
    expect(parseTicketSearch("Tayech")).toEqual({ code: "TAYECH", digits: null, name: "Tayech" });
    expect(parseTicketSearch("234567")).toEqual({ code: "234567", digits: "234567", name: null });
  });
  it("keeps names in any script and drops filter syntax", () => {
    expect(parseTicketSearch("ሐና በቀለ")?.name).toBe("ሐና በቀለ");
    expect(parseTicketSearch("Qana'a")?.name).toBe("Qana'a");
    expect(ticketFilter(parseTicketSearch('x%",id.eq.1),or(Abdi')!)).toBe('passenger_name.ilike."%x id eq 1 or Abdi%"');
    expect(parseTicketSearch('%",()')).toBeNull();
  });
  it("joins every reading in one filter", () => {
    expect(ticketFilter(parseTicketSearch("234567")!)).toBe('check_code.eq.234567,passenger_phone.ilike."%234567%"');
  });
});

describe("splitFound", () => {
  it("puts trips to come first, nearest on top, then the latest that left", () => {
    const t = (id: string, departsAt: string, status: string) => ({ id, departsAt, status });
    const { ahead, gone } = splitFound([
      t("old", "2026-12-01T05:00:00Z", "arrived"), t("far", "2026-12-26T05:00:00Z", "scheduled"),
      t("road", "2026-12-24T05:00:00Z", "departed"), t("near", "2026-12-24T09:00:00Z", "boarding"),
    ]);
    expect(ahead.map((x) => x.id)).toEqual(["near", "far"]);
    expect(gone.map((x) => x.id)).toEqual(["road", "old"]);
  });
});
