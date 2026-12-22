import { describe, expect, it } from "vitest";
import {
  HOLIDAY_NAMES,
  holidayAheadItems,
  MUSLIM_HOLIDAYS,
  fasikaDay,
  holidayDay,
  holidaysBetween,
  holidaysForYear,
  samePeriodLastYear,
  upcomingHolidays,
} from "./holidays";

describe("fasikaDay", () => {
  it("matches the published Orthodox Easter dates", () => {
    expect(fasikaDay(2023)).toBe("2023-04-16");
    expect(fasikaDay(2024)).toBe("2024-05-05");
    expect(fasikaDay(2025)).toBe("2025-04-20");
    expect(fasikaDay(2026)).toBe("2026-04-12");
    expect(fasikaDay(2027)).toBe("2027-05-02");
    expect(fasikaDay(2028)).toBe("2028-04-16");
  });
  it("is always a Sunday", () => {
    for (let y = 2000; y <= 2099; y++) expect(new Date(`${fasikaDay(y)}T00:00:00Z`).getUTCDay()).toBe(0);
  });
  it("refuses years outside the rule's range", () => {
    expect(() => fasikaDay(1899)).toThrow("year_out_of_range");
    expect(() => fasikaDay(2100)).toThrow("year_out_of_range");
  });
});

describe("holidaysForYear", () => {
  it("lists 2026 in day order with the right dates", () => {
    const days = Object.fromEntries(holidaysForYear(2026).map((h) => [h.code, h.day]));
    expect(days).toEqual({
      genna: "2026-01-07",
      timket: "2026-01-19",
      adwa: "2026-03-02",
      abiy_tsom: "2026-02-16",
      siklet: "2026-04-10",
      fasika: "2026-04-12",
      labour_day: "2026-05-01",
      patriots_day: "2026-05-05",
      derg_downfall: "2026-05-28",
      enkutatash: "2026-09-11",
      meskel: "2026-09-27",
      eid_al_fitr: "2026-03-20",
      eid_al_adha: "2026-05-27",
      mawlid: "2026-08-25",
    });
    const list = holidaysForYear(2026).map((h) => h.day);
    expect([...list].sort()).toEqual(list);
  });
  it("follows the Ethiopian leap year: Timket on 20 January, New Year and Meskel a day later", () => {
    expect(holidayDay("timket", 2024)).toBe("2024-01-20");
    expect(holidayDay("timket", 2028)).toBe("2028-01-20");
    expect(holidayDay("enkutatash", 2027)).toBe("2027-09-12");
    expect(holidayDay("meskel", 2027)).toBe("2027-09-28");
    expect(holidayDay("meskel", 2026)).toBe("2026-09-27");
  });
  it("marks Muslim holidays expected until they are past", () => {
    const list = holidaysForYear(2026, "2026-05-01");
    expect(list.find((h) => h.code === "eid_al_fitr")?.expected).toBe(false);
    expect(list.find((h) => h.code === "eid_al_adha")?.expected).toBe(true);
    expect(list.filter((h) => h.kind !== "muslim").every((h) => !h.expected)).toBe(true);
  });
  it("lists no Muslim holidays for a year outside the table, rather than guessing", () => {
    const codes = holidaysForYear(2035).map((h) => h.code);
    expect(codes).not.toContain("eid_al_fitr");
    expect(codes).toContain("fasika");
    expect(holidayDay("mawlid", 2035)).toBeNull();
  });
  it("keeps the table in its own year and the season marker off the public list", () => {
    for (const [year, days] of Object.entries(MUSLIM_HOLIDAYS)) {
      for (const d of Object.values(days)) expect(d?.slice(0, 4)).toBe(year);
    }
    expect(holidaysForYear(2026).find((h) => h.code === "abiy_tsom")?.publicHoliday).toBe(false);
  });
  it("has a name in every language", () => {
    for (const names of Object.values(HOLIDAY_NAMES)) {
      expect(names.en && names.am && names.om).toBeTruthy();
    }
  });
});

describe("samePeriodLastYear", () => {
  it("compares the weeks before last year's Fasika, not the same calendar dates", () => {
    expect(samePeriodLastYear("fasika", 2027)).toEqual({
      code: "fasika",
      holidayDay: "2027-05-02",
      lastYearDay: "2026-04-12",
      fromDay: "2026-03-22",
      toDay: "2026-04-12",
    });
  });
  it("takes a custom window", () => {
    const w = samePeriodLastYear("meskel", 2027, { daysBefore: 7, daysAfter: 2 });
    expect(w).toMatchObject({ lastYearDay: "2026-09-27", fromDay: "2026-09-20", toDay: "2026-09-29" });
  });
  it("returns null when last year's date is not known", () => {
    expect(samePeriodLastYear("eid_al_fitr", 2025)).toBeNull();
    expect(samePeriodLastYear("eid_al_fitr", 2026)?.lastYearDay).toBe("2025-03-30");
  });
  it("refuses silly windows", () => {
    expect(() => samePeriodLastYear("fasika", 2027, { daysBefore: -1 })).toThrow("window_out_of_range");
    expect(() => samePeriodLastYear("fasika", 2027, { daysBefore: 91 })).toThrow("window_out_of_range");
    expect(() => samePeriodLastYear("fasika", 2027, { daysAfter: 1.5 })).toThrow("window_out_of_range");
  });
});

describe("holidaysBetween / upcomingHolidays", () => {
  it("crosses the year boundary", () => {
    expect(holidaysBetween("2026-12-20", "2027-01-20").map((h) => h.code)).toEqual(["genna", "timket"]);
    expect(holidaysBetween("2027-01-20", "2026-12-20")).toEqual([]);
  });
  it("finds what to plan for in the next three weeks", () => {
    expect(upcomingHolidays("2026-12-20").map((h) => h.code)).toEqual(["genna"]);
    expect(upcomingHolidays("2027-04-15").map((h) => [h.code, h.day])).toEqual([
      ["siklet", "2027-04-30"],
      ["labour_day", "2027-05-01"],
      ["fasika", "2027-05-02"],
      ["patriots_day", "2027-05-05"],
    ]);
  });
});

describe("holidayAheadItems", () => {
  it("names the holiday and counts the days in the owner's language", () => {
    expect(holidayAheadItems("2027-01-06", "en").map((h) => [h.name, h.when])).toEqual([
      ["Christmas (Genna)", "Tomorrow"],
      ["Epiphany (Timket)", "In 13 days"],
    ]);
    expect(holidayAheadItems("2027-01-07", "am")[0]).toMatchObject({ name: "ገና", when: "ዛሬ", daysAway: 0 });
    expect(holidayAheadItems("2027-01-10", "om")[0]).toMatchObject({ name: "Cuuphaa", when: "Guyyaa 9 booda" });
  });
  it("is empty in a quiet stretch", () => {
    expect(holidayAheadItems("2026-10-01", "en")).toEqual([]);
  });
});
