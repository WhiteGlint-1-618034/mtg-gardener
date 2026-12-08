/**
 * Cards that do more than one job, and what a good player sees in them.
 *
 * Add new narrow reads here as `todo` tests (`it("…", { todo: "why" }, () => …)`): they run
 * and report without failing the suite. When the parser learns one, drop the `todo` flag so
 * it becomes a real regression test.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCard } from "./parse.ts";
import { readDeck } from "./score.ts";
import { EMPTY_PACKET, type CachedCard, type Deck, type DeckEntry } from "../types.ts";
import { fixtureCard } from "./fixtures/load.ts";

const read = (name: string) => parseCard(fixtureCard(name));
const all = (name: string) => {
  const s = read(name);
  return new Set([...s.produces, ...s.consumes, ...s.implicit, ...s.roles]);
};

describe("The Guardian of Forever", () => {
  it("is a sacrifice outlet (pays with another nontoken creature)", () => {
    assert.ok(read("The Guardian of Forever").produces.has("sacrifice.creature"));
  });
  it("re-triggers ETBs: the sacrificed card comes back", () => {
    assert.ok(read("The Guardian of Forever").produces.has("creature.enter"));
  });
  it("is protection: sac in response to removal, it comes back at end step", () => {
    assert.ok(read("The Guardian of Forever").roles.has("protection"));
  });
});

describe("flicker is protection, not removal", () => {
  for (const name of ["Ephemerate", "Momentary Blink", "Restoration Angel", "Flawless Maneuver"]) {
    it(`${name} is tagged as protection`, () => {
      assert.ok(read(name).roles.has("protection"));
    });
  }
  it("Ephemerate (exile your own creature, then return it) is not removal", () => {
    assert.ok(!read("Ephemerate").produces.has("removal"));
  });
  it("Ephemerate and Momentary Blink re-trigger ETBs", () => {
    assert.ok(read("Ephemerate").produces.has("creature.enter"));
    assert.ok(read("Momentary Blink").produces.has("creature.enter"));
  });
});

describe("other protection pieces", () => {
  for (const name of [
    "Teferi's Protection",
    "Heroic Intervention",
    "Lightning Greaves",
    "Selfless Spirit",
    "Clever Concealment",
    "Kaya's Ghostform",
    "Feign Death",
  ]) {
    it(`${name} is tagged as protection`, () => {
      assert.ok(read(name).roles.has("protection"));
    });
  }
});

describe("secondary uses already read today (keep these working)", () => {
  it("Ashnod's Altar is both a sac outlet and ramp", () => {
    const s = read("Ashnod's Altar");
    assert.ok(s.produces.has("sacrifice.creature"));
    assert.ok(s.roles.has("ramp"));
  });
  it("Viscera Seer is a sac outlet that also scries", () => {
    const s = all("Viscera Seer");
    assert.ok(s.has("sacrifice.creature"));
    assert.ok(s.has("selection"));
  });
  it("Swords to Plowshares is removal", () => {
    assert.ok(read("Swords to Plowshares").roles.has("interaction"));
  });
});

describe("no false protection", () => {
  it("exile-based removal is still removal, not protection", () => {
    for (const name of ["Swords to Plowshares", "Path to Exile"]) {
      assert.ok(read(name).produces.has("removal"), `${name} should be removal`);
      assert.ok(!read(name).roles.has("protection"), `${name} should not be protection`);
    }
  });
  it("a sac outlet that doesn't bring anything back isn't protection", () => {
    assert.ok(!read("Ashnod's Altar").roles.has("protection"));
    assert.ok(!read("Viscera Seer").roles.has("protection"));
  });
});

describe("deck level: secondary uses earn credit", () => {
  it("The Guardian of Forever links to an ETB commander instead of reading as dead weight", () => {
    const commander: CachedCard = {
      ...fixtureCard("Swords to Plowshares"),
      oracleId: "etb-commander",
      name: "Test ETB Commander",
      typeLine: "Legendary Creature — Human Wizard",
      oracleText: "Whenever another creature you control enters, draw a card.",
      colorIdentity: [],
      power: "2",
      toughness: "2",
    };
    const list = [commander, fixtureCard("The Guardian of Forever"), fixtureCard("Ashnod's Altar")];
    const entries: DeckEntry[] = list.map((c, i) => ({
      count: 1,
      name: c.name,
      zone: i === 0 ? "commander" : "main",
    }));
    const cards: Record<string, CachedCard> = {};
    for (const c of list) cards[c.name.toLowerCase()] = c;
    const deck: Deck = {
      id: "m",
      name: commander.name,
      short: "MIS",
      createdAt: 0,
      rawList: "",
      entries,
      cards,
      unresolved: [],
      commanderName: commander.name,
      format: "commander",
      packet: { ...EMPTY_PACKET },
      analysis: null,
      soil: null,
    };
    const row = readDeck(deck)?.rows.find((r) => r.card.name === "The Guardian of Forever");
    assert.ok(row, "Guardian should be scored");
    assert.ok(row.vital, `Guardian should be vital, factors: ${row.factors.join("; ")}`);
    assert.ok(row.factors.some((f) => f.includes("creature.enter")));
    assert.ok(row.factors.some((f) => f.includes("protection")));
  });
});

describe("Scryfall Tagger tags add uses the regex can't see", () => {
  it("a protection tag adds the protection role to an otherwise blank card", () => {
    const blank = {
      ...fixtureCard("Swords to Plowshares"),
      name: "Blank Test",
      oracleText: "",
      typeLine: "Instant",
    };
    assert.ok(!parseCard(blank).roles.has("protection"));
    assert.ok(parseCard({ ...blank, tags: ["gives-indestructible"] }).roles.has("protection"));
  });
  it("unknown tags are ignored", () => {
    const before = parseCard(fixtureCard("Sol Ring"));
    const after = parseCard({ ...fixtureCard("Sol Ring"), tags: ["not-a-real-tag"] });
    assert.deepEqual([...after.roles].sort(), [...before.roles].sort());
  });
});
