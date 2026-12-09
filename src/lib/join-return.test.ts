import { describe, expect, it } from "vitest";
import { joinReturnPath, withJoinReturn } from "./join-return";

describe("joinReturnPath", () => {
  it("keeps the join screen and a well-formed code", () => {
    expect(joinReturnPath("/join")).toBe("/join");
    expect(joinReturnPath("/join/K7PQ4M")).toBe("/join/K7PQ4M");
    expect(joinReturnPath("/join/k7pq-4m")).toBe("/join/K7PQ4M");
  });

  it("refuses anything else", () => {
    for (const bad of ["/", "/fees", "//evil.example/join/K7PQ4M", "https://evil.example/join/K7PQ4M", "/join/K7PQ4M/../../fees", "/join/OOOOOO", "/join/", "/join?x=1", "", null, 5]) {
      expect(joinReturnPath(bad)).toBeNull();
    }
  });
});

describe("withJoinReturn", () => {
  it("adds the return path only when it is valid", () => {
    expect(withJoinReturn("/login", "/join/K7PQ4M")).toBe("/login?next=%2Fjoin%2FK7PQ4M");
    expect(withJoinReturn("/signup", "/fees")).toBe("/signup");
  });
});
