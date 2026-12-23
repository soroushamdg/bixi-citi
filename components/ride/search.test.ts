import { describe, expect, it } from "vitest";
import { entry, searchIn, type Hit } from "./search";

const h = (kind: Hit["kind"], name: string, sub: string): Hit => ({ kind, name, sub, lat: 45.5, lon: -73.6 });
const ALL = [entry(h("Place", "Belvédère Kondiaronk", "Mont-Royal"), 4), entry(h("Place", "Avenue du Mont-Royal", "Le Plateau"), 4), entry(h("Neighbourhood", "Mont-Royal", ""), 3), entry(h("Street", "Boulevard Saint-Joseph Est", "2 km"), 1.3)];

describe("searchIn", () => {
  it("puts what is called so before what merely lies there", () => {
    const r = searchIn(ALL, "mont royal").map((x) => x.name);
    expect(r.slice(0, 2).sort()).toEqual(["Avenue du Mont-Royal", "Mont-Royal"]);
    expect(r[2]).toBe("Belvédère Kondiaronk");
  });
  it("reads short forms and ignores accents", () => {
    expect(searchIn(ALL, "st joseph")[0].name).toBe("Boulevard Saint-Joseph Est");
    expect(searchIn(ALL, "belvedere")[0].name).toBe("Belvédère Kondiaronk");
    expect(searchIn(ALL, "zzz")).toEqual([]);
  });
});
