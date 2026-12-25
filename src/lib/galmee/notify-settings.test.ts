import { describe, expect, it } from "vitest";
import {
  NOTIFY_DEFAULTS,
  NOTIFY_STRINGS,
  OBSERVANCES,
  QUIET_FROM_OPTIONS,
  QUIET_TO_OPTIONS,
  fromRow,
  parseNotifySettings,
  toHhMm,
} from "./notify-settings";

describe("options", () => {
  it("offer half hours inside the database bounds and include the defaults", () => {
    expect(QUIET_FROM_OPTIONS[0]).toBe("19:00");
    expect(QUIET_FROM_OPTIONS.at(-1)).toBe("23:00");
    expect(QUIET_FROM_OPTIONS).toHaveLength(9);
    expect(QUIET_TO_OPTIONS).toEqual(["06:00", "06:30", "07:00", "07:30", "08:00"]);
    expect(QUIET_FROM_OPTIONS).toContain(NOTIFY_DEFAULTS.quietFrom);
    expect(QUIET_TO_OPTIONS).toContain(NOTIFY_DEFAULTS.quietTo);
  });
});

describe("toHhMm", () => {
  it("reads Postgres time values", () => {
    expect(toHhMm("21:00:00")).toBe("21:00");
    expect(toHhMm("06:30")).toBe("06:30");
    expect(toHhMm("07:15:00.5")).toBe("07:15");
  });
  it("rejects anything else", () => {
    for (const v of ["24:00", "9:00", "21:60", "", null, 2100, "21:00 "]) expect(toHhMm(v)).toBeNull();
  });
});

describe("fromRow", () => {
  it("uses the saved row", () => {
    expect(fromRow({ quiet_from: "22:30:00", quiet_to: "07:00:00", observance: "islamic" })).toEqual({
      quietFrom: "22:30",
      quietTo: "07:00",
      observance: "islamic",
    });
  });
  it("falls back to the defaults when nothing was saved or a value is odd", () => {
    expect(fromRow(null)).toEqual(NOTIFY_DEFAULTS);
    expect(fromRow(undefined)).toEqual(NOTIFY_DEFAULTS);
    expect(fromRow({ quiet_from: "x", observance: "pagan" })).toEqual(NOTIFY_DEFAULTS);
  });
});

describe("parseNotifySettings", () => {
  it("accepts values inside the bounds", () => {
    expect(parseNotifySettings({ quietFrom: "19:00", quietTo: "08:00", observance: "both" })).toEqual({
      quietFrom: "19:00",
      quietTo: "08:00",
      observance: "both",
    });
  });
  it("refuses values the database would refuse", () => {
    expect(parseNotifySettings({ quietFrom: "18:30", quietTo: "06:30", observance: "none" })).toBeNull();
    expect(parseNotifySettings({ quietFrom: "23:30", quietTo: "06:30", observance: "none" })).toBeNull();
    expect(parseNotifySettings({ quietFrom: "21:00", quietTo: "05:30", observance: "none" })).toBeNull();
    expect(parseNotifySettings({ quietFrom: "21:00", quietTo: "08:30", observance: "none" })).toBeNull();
    expect(parseNotifySettings({ quietFrom: "21:00", quietTo: "06:30", observance: "ISLAMIC" })).toBeNull();
    expect(parseNotifySettings({})).toBeNull();
  });
});

it("has every string in am, om and en, with a label for each choice", () => {
  const keys = Object.keys(NOTIFY_STRINGS.en).sort();
  for (const lang of ["am", "om", "en"] as const) {
    expect(Object.keys(NOTIFY_STRINGS[lang]).sort()).toEqual(keys);
    for (const o of OBSERVANCES) expect(NOTIFY_STRINGS[lang].observance[o].length).toBeGreaterThan(1);
  }
});
