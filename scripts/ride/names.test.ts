import { describe, expect, it } from "vitest";
import { TREE } from "../../lib/ride/format";
import { plate, shopName, streetKey, tradeOf, treeKind } from "./names";

describe("street names", () => {
  it("reads one street from every spelling", () => {
    for (const s of ["avenue du Mont-Royal Est  (MTL)", "Avenue du Mont-Royal Est", "Mont-Royal E"]) expect(streetKey(s)).toBe("mont royal est");
    expect(streetKey("avenue de l' Hôtel-de-Ville  (MTL)")).toBe(streetKey("Avenue de l'Hôtel-de-Ville"));
    expect(streetKey("rue D'Iberville  (MTL)")).toBe(streetKey("Rue D'Iberville"));
    expect(streetKey("boulevard De Maisonneuve Ouest  (MTL+WMT)")).toBe(streetKey("Boulevard De Maisonneuve Ouest"));
  });
  it("keeps numbered avenues and different streets apart", () => {
    expect(streetKey("24e Avenue")).toBe("24e avenue");
    expect(streetKey("Rue Rachel Est")).not.toBe(streetKey("Rue Rachel Ouest"));
  });
  it("shortens for a plate", () => { expect(plate("Avenue du Mont-Royal Est")).toBe("av. du Mont-Royal E."); expect(plate("Rue Saint-Denis")).toBe("rue Saint-Denis"); });
});

describe("shop names", () => {
  it("settles capitals and drops legal suffixes", () => {
    expect(shopName("SOARES ET FILS ÉPICERIE INC.")).toBe("Soares et Fils Épicerie");
    expect(shopName("MAISON DE L'AMITIÉ")).toBe("Maison de l'Amitié");
    expect(shopName("Café Olimpico")).toBe("Café Olimpico");
    expect(shopName("SAQ")).toBe("SAQ");
  });
  it("blanks numbered companies and vacancies", () => {
    expect(shopName("9123-4567 Québec inc.")).toBe("");
    expect(shopName("VACANT")).toBe("");
  });
  it("maps trades", () => {
    expect(tradeOf("Biens courants", "Alimentation", "Dépanneur (incluant tabagie)", "Chez Lee")).toBe("depanneur");
    expect(tradeOf("Biens courants", "Alimentation", "Boulangerie, Chocolaterie, Confiserie, Pâtisserie", "Fairmount Bagel")).toBe("bagel");
    expect(tradeOf("VACANT", "VACANT", "VACANT", "")).toBe("vacant");
    expect(tradeOf("Restauration, divertissement et hôtellerie", "Restauration", "Café, Salon de thé", "Olimpico")).toBe("cafe");
  });
});

it("groups species", () => {
  expect(treeKind("Acer saccharinum")).toBe(TREE.silverMaple);
  expect(treeKind("Acer platanoides 'Crimson King'")).toBe(TREE.maple);
  expect(treeKind("Gleditsia triacanthos 'Skyline'")).toBe(TREE.honeyLocust);
  expect(treeKind("", "Épinette du Colorado")).toBe(TREE.spruce);
  expect(treeKind("Tilleul")).toBe(TREE.linden);
});
