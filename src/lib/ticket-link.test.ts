import { describe, expect, it } from "vitest";
import { cleanCode } from "./ticket-check";
import { ticketLink } from "./ticket-link";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("ticketLink", () => {
  it("opens the ticket in the bot, within what Telegram accepts", () => {
    const link = ticketLink("GalmeeBot", id)!;
    expect(link).toBe("https://t.me/GalmeeBot?start=tk_0f8fad5bd9cb469fa16570867728950e");
    expect(new URL(link).searchParams.get("start")!.length).toBeLessThanOrEqual(64);
  });
  it("is not there without a bot name or with a wrong id", () => {
    expect(ticketLink(null, id)).toBeNull();
    expect(ticketLink("bad name/", id)).toBeNull();
    expect(ticketLink("GalmeeBot", "12")).toBeNull();
  });
  it("is never taken for the code at the bus door", () => {
    expect(cleanCode(ticketLink("GalmeeBot", id)!)).toBeNull();
  });
});
