import { describe, expect, it } from "vitest";
import { parseParcelSearch, readWaybillCode, waybillCode } from "./parcel-search";

describe("parseParcelSearch", () => {
  it("takes a short number and a scanned code as the waybill", () => {
    expect(parseParcelSearch(" 1042 ")).toEqual({ by: "waybill", no: 1042 });
    expect(parseParcelSearch(waybillCode(1042))).toEqual({ by: "waybill", no: 1042 });
    expect(parseParcelSearch("wb-7")).toEqual({ by: "waybill", no: 7 });
  });
  it("finds one phone however it is written", () => {
    for (const p of ["0911 23 45 67", "+251911234567", "251-911-234567", "911234567"]) expect(parseParcelSearch(p)).toEqual({ by: "phone", digits: "911234567" });
  });
  it("looks for a name in any script, without wildcards or filter syntax", () => {
    expect(parseParcelSearch("ሀዊ ገመዳ")).toEqual({ by: "name", name: "ሀዊ ገመዳ" });
    expect(parseParcelSearch('Ha%wi",id.eq.1)')).toEqual({ by: "name", name: "Ha wi id eq 1" });
    expect(parseParcelSearch("B'oona")).toEqual({ by: "name", name: "B'oona" });
  });
  it("gives nothing to look for instead of everything", () => {
    for (const p of ["", "  ", "%", "+", "0", "a"]) expect(parseParcelSearch(p)).toBeNull();
  });
});

describe("readWaybillCode", () => {
  it("refuses codes that are not waybills", () => {
    for (const c of ["A7K2MP", "https://example.com/WB-1", "WB-", "WB-0", "1042"]) expect(readWaybillCode(c)).toBeNull();
  });
});
