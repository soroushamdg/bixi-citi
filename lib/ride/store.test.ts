import { describe, expect, it } from "vitest";
import { DEFAULTS, readSaved } from "./store";

describe("saved progress", () => {
  it("keeps what was saved", () => {
    const s = { settings: { ...DEFAULTS, season: "winter" as const, minute: 60, sound: false }, finds: { cross: 5 }, hoods: ["Plateau"], docks: ["12"], metres: 900, tricks: { Hop: 2 } };
    expect(readSaved(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });
  it("drops what makes no sense", () => {
    for (const bad of [null, 3, "x", [], { settings: null, finds: null, hoods: "a", metres: "far" }]) expect(readSaved(bad)).toEqual({ settings: DEFAULTS, finds: {}, hoods: [], docks: [], metres: 0, tricks: {} });
    const r = readSaved({ settings: { season: "spring", minute: null, volume: 9, hud: "yes" }, docks: ["1", 2, "1"], finds: { a: 1, b: null } });
    expect(r.settings).toEqual({ ...DEFAULTS, volume: 1 });
    expect(r.docks).toEqual(["1"]);
    expect(r.finds).toEqual({ a: 1 });
  });
});
