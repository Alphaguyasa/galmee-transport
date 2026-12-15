import { describe, expect, it } from "vitest";
import { phoneKey, regularPassengers } from "./regular-passengers";

describe("phoneKey", () => {
  it("treats +251, 251, 0 and bare forms as one number", () => {
    expect(phoneKey("+251 911-22 33 44")).toBe("0911223344");
    expect(phoneKey("251911223344")).toBe("0911223344");
    expect(phoneKey("0911 223344")).toBe("0911223344");
    expect(phoneKey("911223344")).toBe("0911223344");
  });
});

describe("regularPassengers", () => {
  const tk = (phone: string | null, name: string | null, route: string, departsAt: string, fare = 250) => ({ phone, name, route, departsAt, fare });
  it("groups trips by phone, most trips first, latest name, routes by use", () => {
    const r = regularPassengers([
      tk("0911223344", "Hawi", "Shashamane → Hawassa", "2026-12-01T05:30:00Z"),
      tk("+251911223344", "Hawi G.", "Shashamane → Hawassa", "2026-12-08T05:30:00Z"),
      tk("911223344", null, "Shashamane → Addis Ababa", "2026-12-10T05:30:00Z", 600),
      tk("0922334455", "Tolosa", "Shashamane → Dodola", "2026-12-02T05:30:00Z"),
      tk("0922334455", "Tolosa", "Shashamane → Dodola", "2026-12-12T05:30:00Z"),
      tk("0933445566", "Once", "Shashamane → Hawassa", "2026-12-03T05:30:00Z"),
      tk(null, "No phone", "Shashamane → Hawassa", "2026-12-03T05:30:00Z"),
    ]);
    expect(r).toEqual([
      { phone: "0911223344", name: "Hawi G.", trips: 3, spent: 1100, routes: ["Shashamane → Hawassa", "Shashamane → Addis Ababa"], lastTrip: "2026-12-10T05:30:00Z" },
      { phone: "0922334455", name: "Tolosa", trips: 2, spent: 500, routes: ["Shashamane → Dodola"], lastTrip: "2026-12-12T05:30:00Z" },
    ]);
  });
});
