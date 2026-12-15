import { describe, expect, it } from "vitest";
import { smsHref, telegramShareHref } from "./share-links";

describe("share links", () => {
  it("sms link keeps the number's digits and the message intact", () => {
    const href = smsHref("+251 911-22 33 44", "ሻሸመኔ → ሀዋሳ 08:30");
    expect(href.startsWith("sms:+251911223344?body=")).toBe(true);
    expect(decodeURIComponent(href.split("body=")[1])).toBe("ሻሸመኔ → ሀዋሳ 08:30");
    expect(smsHref("0911 223344", "x")).toBe("sms:0911223344?body=x");
  });
  it("telegram share carries the text", () => {
    expect(decodeURIComponent(telegramShareHref("Seat 12 & bus 7").split("url=")[1])).toBe("Seat 12 & bus 7");
  });
});
