import { describe, expect, it } from "vitest";
import { mayTakePhoto, photoRefusal } from "./parcel-photo";

describe("parcel photo", () => {
  it("is taken by anyone while the parcel is at the counter, and the first one also later", () => {
    expect(mayTakePhoto({ status: "received", photoPath: "x" }, false)).toBe(true);
    expect(mayTakePhoto({ status: "loaded", photoPath: null }, false)).toBe(true);
  });
  it("is replaced only by owner or manager once the parcel is on its way", () => {
    expect(mayTakePhoto({ status: "loaded", photoPath: "x" }, false)).toBe(false);
    expect(mayTakePhoto({ status: "arrived", photoPath: "x" }, true)).toBe(true);
  });
  it("is closed after collection", () => {
    for (const status of ["collected", "cancelled"]) expect(mayTakePhoto({ status, photoPath: null }, true)).toBe(false);
  });
  it("says why a waiting photo was refused", () => {
    expect(photoRefusal("bad_status")).toBe("closed");
    expect(photoRefusal("new row violates row-level security policy")).toBe("closed");
    expect(photoRefusal("not_allowed")).toBe("locked");
    expect(photoRefusal("file_missing")).toBe("other");
  });
});
