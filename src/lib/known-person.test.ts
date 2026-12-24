import { describe, expect, it } from "vitest";
import { latestName, phoneForms } from "./known-person";

describe("phoneForms", () => {
  it("gives both stored forms once the number is whole", () => {
    for (const p of ["0911 610 001", "+251911610001", "251-911-610-001"]) expect(phoneForms(p)).toEqual(["0911610001", "+251911610001"]);
    for (const p of ["", "0911", "091161000", "09116100011", "0011610001", "0911610001),id.eq.1"]) expect(phoneForms(p)).toBeNull();
  });
});

describe("latestName", () => {
  it("takes the newest record that has a name", () => {
    expect(
      latestName([{ name: "Meron", at: "2026-12-01T00:00:00Z" }, { name: " ሜሮን አስፋው ", at: "2026-12-20T00:00:00Z" }, { name: null, at: "2026-12-24T00:00:00Z" }, { name: " ", at: "2026-12-24T00:00:00Z" }]),
    ).toBe("ሜሮን አስፋው");
    expect(latestName([])).toBeNull();
  });
});
