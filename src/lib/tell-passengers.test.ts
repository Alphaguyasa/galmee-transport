import { describe, expect, it } from "vitest";
import { minutesLate, onePerPhone, situationOf } from "./tell-passengers";

describe("telling passengers", () => {
  it("writes once to a phone that has several seats", () => {
    expect(onePerPhone([{ seat: 9, phone: "0911", name: "Abel" }, { seat: 2, phone: null, name: "Sara" }, { seat: 4, phone: "0911", name: null }, { seat: 5, phone: "0922", name: null }])).toEqual([
      { phone: "0911", name: "Abel", seats: [4, 9] },
      { phone: "0922", name: null, seats: [5] },
      { phone: null, name: "Sara", seats: [2] },
    ]);
  });
  it("reads what happened", () => {
    expect([situationOf("late60"), situationOf("off"), situationOf("nonsense"), situationOf(undefined)]).toEqual(["late60", "off", "late30", "late30"]);
    expect([minutesLate("late120"), minutesLate("boarding")]).toEqual([120, null]);
  });
});
