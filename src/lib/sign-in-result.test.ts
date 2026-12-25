import { describe, expect, it } from "vitest";
import { signInResult } from "./sign-in-result";

describe("signInResult", () => {
  it("says the password is wrong only when it was", () => {
    expect(signInResult(null)).toBe("ok");
    expect(signInResult({ status: 400, code: "invalid_credentials" })).toBe("wrong");
    expect(signInResult({ status: 400, code: "email_not_confirmed" })).toBe("unconfirmed");
  });
  it("asks to wait when nobody looked at the password", () => {
    expect(signInResult({ status: 429, code: "over_request_rate_limit" })).toBe("later");
    expect(signInResult({ status: 503 })).toBe("later");
    expect(signInResult({ status: 0 })).toBe("later");
    expect(signInResult({})).toBe("later");
  });
});
