import { describe, expect, it } from "vitest";
import { phoneMessageStrings, readSent, saidTime, smsHref, smsNumber, writeSent } from "./phone-messages";

describe("messages from the business's own phone", () => {
  it("takes numbers an SMS app can use", () => {
    expect(smsNumber("0911 23-45 67")).toBe("0911234567");
    expect(smsNumber("+251 911 234567")).toBe("+251911234567");
    for (const bad of [null, undefined, "", "911", "call me"]) expect(smsNumber(bad)).toBeNull();
  });
  it("carries every letter of the text", () => {
    expect(smsHref("0911234567", "ነገ 2:00 & በሰዓቱ?\nሰላም")).toBe(`sms:0911234567?body=${encodeURIComponent("ነገ 2:00 & በሰዓቱ?\nሰላም")}`);
  });
  it("remembers what was opened for a month", () => {
    const sent = new Map([["a", "2026-12-23"], ["old", "2026-11-01"]]);
    expect([...readSent(writeSent(sent), "2026-12-23").keys()]).toEqual(["a"]);
    for (const broken of [null, "", "[", "3", '{"a":5}']) expect(readSent(broken, "2026-12-23").size).toBe(0);
  });
  it("says the time the way people do", () => {
    expect([saidTime("08:00", "am"), saidTime("12:15", "am"), saidTime("18:00", "am"), saidTime("05:30", "am")]).toEqual(["ጠዋት 2:00 (08:00)", "ከሰዓት 6:15 (12:15)", "ማታ 12:00 (18:00)", "ማታ 11:30 (05:30)"]);
    expect(saidTime("09:05", "om")).toBe("ganama 3:05 (09:05)");
    expect(saidTime("09:05", "en")).toBe("09:05");
  });
  it("has the same words in every language", () => {
    const keys = Object.keys(phoneMessageStrings("en"));
    for (const lang of ["am", "om"]) expect(Object.keys(phoneMessageStrings(lang))).toEqual(keys);
    expect(phoneMessageStrings("fr")).toBe(phoneMessageStrings("en"));
  });
});
