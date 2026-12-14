import { describe, expect, it } from "vitest";
import { fixPhone, planSetupImport, setupImportTemplate, type KnownSetup } from "./setup-import";

const none: KnownSetup = { routes: [], vehicles: [], drivers: [] };

describe("routes", () => {
  it("reads an Amharic header, birr amounts, and skips bad, known and repeated lines", () => {
    const csv = "መነሻ,መድረሻ,ዋጋ\nShashamane,Hawassa,\"1,200 ብር\"\nShashamane,Addis Ababa,650\nX,Dodola,100\nshashamane, hawassa ,130\nShashamane,Arsi Negele,abc\n";
    const known = { ...none, routes: [{ origin: "Shashamane", destination: "Addis Ababa" }] };
    const plan = planSetupImport("routes", csv, known);
    expect(plan.rows).toEqual([{ origin: "Shashamane", destination: "Hawassa", fare: 1200, line: 2 }]);
    expect(plan.problems).toEqual([
      { line: 3, problem: "alreadyThere" },
      { line: 4, problem: "invalid" },
      { line: 5, problem: "duplicateInFile" },
      { line: 6, problem: "invalid" },
    ]);
  });
  it("without a header the columns are origin, destination, fare", () => {
    expect(planSetupImport("routes", "Shashamane;Dodola;150", none).rows).toEqual([{ origin: "Shashamane", destination: "Dodola", fare: 150, line: 1 }]);
  });
});

describe("buses", () => {
  it("plates match however they are spaced; seats are checked like the form (4 to 80)", () => {
    const csv = "taargaa,maqaa,teessoo\nOR 3-12345,Bus 1,60\nor312345,Bus 1 again,60\nAA 2-55555,,100\nAA 2-66666,Minibus,12\n";
    const plan = planSetupImport("buses", csv, { ...none, vehicles: [{ plate: "AA 2 66666" }] });
    expect(plan.rows).toEqual([{ plate: "OR 3-12345", name: "Bus 1", seats: 60, line: 2 }]);
    expect(plan.problems.map((p) => p.problem)).toEqual(["duplicateInFile", "invalid", "alreadyThere"]);
  });
});

describe("drivers", () => {
  it("puts back a phone's leading 0, flags a bad phone, phone is optional", () => {
    const csv = "name,phone\nTolosa Gemechu,911223344\nAbebe Kebede,12345\nDawit K.,\n";
    const plan = planSetupImport("drivers", csv, none);
    expect(plan.rows).toEqual([
      { name: "Tolosa Gemechu", phone: "0911223344", line: 2 },
      { name: "Dawit K.", phone: "", line: 4 },
    ]);
    expect(plan.problems).toEqual([{ line: 3, problem: "phone" }]);
  });
  it("fixPhone leaves anything else alone", () => {
    expect(fixPhone("0911 22-33-44")).toBe("0911223344");
    expect(fixPhone("+251911223344")).toBe("+251911223344");
    expect(fixPhone("12345")).toBe("12345");
  });
});

describe("limits and templates", () => {
  it("stops at 200 rows", () => {
    const csv = Array.from({ length: 205 }, (_, i) => `Driver ${i},`).join("\n");
    const plan = planSetupImport("drivers", csv, none);
    expect(plan.rows).toHaveLength(200);
    expect(plan.tooMany).toBe(true);
  });
  it("each template reads back as one valid row", () => {
    for (const kind of ["routes", "buses", "drivers"] as const)
      for (const locale of ["am", "om", "en"] as const) expect(planSetupImport(kind, setupImportTemplate(kind, locale), none).rows).toHaveLength(1);
  });
});
