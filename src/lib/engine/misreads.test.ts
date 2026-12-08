/**
 * Cards the engine reads too narrowly today.
 *
 * Each case says what a good player sees in the card. Cases marked `todo` are known gaps:
 * they run and report, but don't fail the suite. When the parser learns to read one,
 * drop the `todo` flag so it becomes a real regression test.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCard } from "./parse.ts";
import { fixtureCard } from "./fixtures/load.ts";

const read = (name: string) => parseCard(fixtureCard(name));
const all = (name: string) => {
  const s = read(name);
  return new Set([...s.produces, ...s.consumes, ...s.implicit, ...s.roles]);
};

describe("The Guardian of Forever", () => {
  it(
    "is a sacrifice outlet (pays with another nontoken creature)",
    { todo: "'another nontoken creature' slips past the sacrifice regex" },
    () => {
      assert.ok(read("The Guardian of Forever").produces.has("sacrifice.creature"));
    },
  );
  it(
    "re-triggers ETBs: the sacrificed card comes back",
    { todo: "'return that card to the battlefield' has no type word, so no creature.enter" },
    () => {
      assert.ok(read("The Guardian of Forever").produces.has("creature.enter"));
    },
  );
  it(
    "is protection: sac in response to removal, it comes back at end step",
    { todo: "no 'protection' role for self-sac-and-return yet" },
    () => {
      assert.ok(read("The Guardian of Forever").roles.has("protection"));
    },
  );
});

describe("flicker is protection, not removal", () => {
  for (const name of ["Ephemerate", "Momentary Blink", "Restoration Angel", "Flawless Maneuver"]) {
    it(`${name} is tagged as protection`, { todo: "no 'protection' role yet" }, () => {
      assert.ok(read(name).roles.has("protection"));
    });
  }
  it(
    "Ephemerate (exile your own creature, then return it) is not removal",
    { todo: "'exile target' always reads as removal" },
    () => {
      assert.ok(!read("Ephemerate").produces.has("removal"));
    },
  );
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
    it(`${name} is tagged as protection`, { todo: "no 'protection' role yet" }, () => {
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
