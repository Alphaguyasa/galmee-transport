import { describe, expect, it } from "vitest";
import { passwordProblem, passwordWords, resetAnswer, saveProblem } from "./new-password";

describe("a new password", () => {
  it("is long enough, not too long, and written twice the same", () => {
    expect(passwordProblem("short", "short")).toBe("short");
    expect(passwordProblem(null, null)).toBe("short");
    expect(passwordProblem("ሀ".repeat(25), "ሀ".repeat(25))).toBe("long");
    expect(passwordProblem("long enough 1", "long enough 2")).toBe("differ");
    expect(passwordProblem("long enough 1", "long enough 1")).toBeNull();
  });
  it("says why it was not saved", () => {
    expect(saveProblem(null)).toBeNull();
    expect(saveProblem({ status: 422, code: "same_password" })).toBe("same");
    expect(saveProblem({ status: 422, code: "weak_password" })).toBe("weak");
    expect(saveProblem({ status: 401, code: "session_not_found" })).toBe("link");
    expect(saveProblem({ status: 500 })).toBe("later");
    expect(saveProblem({})).toBe("later");
  });
});

describe("the answer to a request for a link", () => {
  it("never tells an address with an account from one without", () => {
    // The first is what an unknown address gets; the login service gives the others only when there is an account.
    for (const e of [null, { status: 429, code: "over_email_send_rate_limit" }, { status: 429 }, { status: 500, code: "unexpected_failure" }]) expect(resetAnswer(e)).toBe("sent");
  });
  it("says what holds for every address", () => {
    expect(resetAnswer({ status: 429, code: "over_request_rate_limit" })).toBe("busy");
    expect(resetAnswer({ status: 400, code: "email_address_invalid" })).toBe("email");
    expect(resetAnswer({ status: 0 })).toBe("failed");
    expect(resetAnswer({ status: 503 })).toBe("failed");
  });
});

it("has every sentence in the three languages", () => {
  const keys = Object.keys(passwordWords("en")).sort();
  for (const lang of ["am", "om"]) {
    expect(Object.keys(passwordWords(lang)).sort()).toEqual(keys);
    for (const [k, v] of Object.entries(passwordWords(lang))) expect(v, k).not.toBe(passwordWords("en")[k as "sent"]);
  }
  expect(passwordWords("am").noMail).toContain("ገልሜ");
});
