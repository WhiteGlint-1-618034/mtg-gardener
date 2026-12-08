/**
 * Whole-engine regression tests on real 100-card lists (src/lib/engine/fixtures/decks).
 * Each assertion is a call a strong Commander player would make about that deck.
 * Uses the real catalog, so it also checks catalog + tags + scoring + judge together.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { deckFromList } from "../../../scripts/review/review-deck.ts";
import { judgeDeck, type Judgment } from "../catalog/judge.ts";
import { loadCatalog } from "../catalog/load.ts";
import { parseCard } from "./parse.ts";
import { FIXTURE_DIR } from "./fixtures/load.ts";
import type { Catalog } from "../catalog/types.ts";

let catalog: Catalog;
const judged = new Map<string, Judgment>();
async function judge(file: string) {
  if (!judged.has(file)) {
    const { deck } = await deckFromList(readFileSync(join(FIXTURE_DIR, "decks", file), "utf8"));
    judged.set(file, judgeDeck(deck, catalog));
  }
  return judged.get(file)!;
}
const trimmed = (j: Judgment) => new Set(j.trim.map((t) => t.name));

before(async () => {
  catalog = await loadCatalog();
});

describe("staples are never the first cuts", () => {
  it("Meren keeps its rocks and tutors", async () => {
    const cut = trimmed(await judge("meren.txt"));
    for (const name of [
      "Sol Ring",
      "Arcane Signet",
      "Fellwar Stone",
      "Golgari Signet",
      "Demonic Tutor",
      "Toxic Deluge",
    ]) {
      assert.ok(!cut.has(name), `${name} should not be cut`);
    }
  });
  it("Atraxa keeps dorks, rocks, Rhystic Study and Sylvan Library", async () => {
    const cut = trimmed(await judge("atraxa.txt"));
    for (const name of [
      "Birds of Paradise",
      "Llanowar Elves",
      "Arcane Signet",
      "Chromatic Lantern",
      "Rhystic Study",
      "Sylvan Library",
      "Mystic Remora",
    ]) {
      assert.ok(!cut.has(name), `${name} should not be cut`);
    }
  });
});

describe("commander-specific payoffs are read", () => {
  it("Atraxa: counter doublers, planeswalkers and The Chain Veil link to proliferate", async () => {
    const cut = trimmed(await judge("atraxa.txt"));
    for (const name of [
      "Doubling Season",
      "The Chain Veil",
      "Vorinclex, Monstrous Raider",
      "Ajani, Mentor of Heroes",
    ]) {
      assert.ok(!cut.has(name), `${name} should not be cut`);
    }
  });
  it("Krenko: token payoffs, goblins and haste gear stay", async () => {
    const cut = trimmed(await judge("krenko.txt"));
    for (const name of [
      "Impact Tremors",
      "Goblin Bombardment",
      "Purphoros, God of the Forge",
      "Coat of Arms",
      "Shared Animosity",
      "Goblin King",
      "Goblin Lackey",
      "Lightning Greaves",
      "Swiftfoot Boots",
    ]) {
      assert.ok(!cut.has(name), `${name} should not be cut`);
    }
  });
  it("Krenko: off-identity cards are still flagged", async () => {
    const cut = trimmed(await judge("krenko.txt"));
    for (const name of ["Craterhoof Behemoth", "Grove of the Burnwillows", "Weirding Wood"])
      assert.ok(cut.has(name), `${name} is off-identity`);
  });
  it("Atraxa (counters) has a way to win", async () => {
    assert.doesNotMatch(
      (await judge("atraxa.txt")).template,
      /Nothing here actually ends the game/,
    );
  });
});

describe("grow suggests real cards, on plan", () => {
  for (const file of ["meren.txt", "krenko.txt", "atraxa.txt"]) {
    it(`${file}: every suggestion is a card Commander players actually run`, async () => {
      const j = await judge(file);
      assert.ok(j.grow.length > 0);
      for (const g of j.grow) {
        const rank = catalog.byName.get(g.name.toLowerCase())?.er;
        assert.ok(rank == null || rank <= 12000, `${g.name} has EDHREC rank ${rank}`);
      }
    });
  }
  it("no Happy Dead Squirrel or Maze's End for Atraxa", async () => {
    const names = (await judge("atraxa.txt")).grow.map((g) => g.name);
    assert.ok(!names.includes("Happy Dead Squirrel") && !names.includes("Maze's End"));
  });
  it("Krenko gets goblins suggested", async () => {
    const j = await judge("krenko.txt");
    assert.ok(
      j.grow.some((g) =>
        catalog.byName.get(g.name.toLowerCase())?.t.toLowerCase().includes("goblin"),
      ),
    );
  });
  it("suggestions are spread across jobs (max 4 per reason)", async () => {
    const reasons = new Map<string, number>();
    for (const g of (await judge("krenko.txt")).grow) {
      const key = g.reason.split(".")[0]!;
      reasons.set(key, (reasons.get(key) ?? 0) + 1);
    }
    assert.ok([...reasons.values()].every((n) => n <= 4));
  });
});

describe("card reads", () => {
  const read = (name: string) => {
    const sig = catalog.byName.get(name.toLowerCase())!;
    return parseCard({
      oracleId: sig.id,
      name: sig.n,
      typeLine: sig.t,
      oracleText: sig.o,
      manaCost: sig.mc,
      cmc: sig.cmc,
      colors: sig.ci,
      colorIdentity: sig.ci,
      producedMana: sig.prod,
      keywords: sig.kw,
      power: sig.pw,
      toughness: sig.tu,
      legalities: {},
      image: null,
      imageBack: null,
      releasedAt: null,
      usd: null,
      tags: catalog.tags.get(sig.n.toLowerCase()),
    });
  };
  it("Coat of Arms is an anthem, not a wipe", () => {
    const s = read("Coat of Arms");
    assert.ok(!s.produces.has("wipe"));
    assert.ok(s.consumes.has("creature.wide"));
  });
  it("Pernicious Deed and Toxic Deluge are wipes", () => {
    assert.ok(read("Pernicious Deed").produces.has("wipe"));
    assert.ok(read("Toxic Deluge").produces.has("wipe"));
  });
  it("Path to Exile is removal, not your ramp", () => {
    const s = read("Path to Exile");
    assert.ok(s.roles.has("interaction"));
    assert.ok(!s.roles.has("ramp"));
  });
  it("Doubling Season makes counters; Anointed Procession doesn't", () => {
    assert.ok(read("Doubling Season").produces.has("counter.any"));
    assert.ok(!read("Anointed Procession").produces.has("counter.any"));
  });
  it("Meren's experience counters don't make it a proliferate deck", () => {
    assert.ok(!read("Meren of Clan Nel Toth").consumes.has("counter.any"));
  });
  it("Thousand-Year Elixir and Lightning Greaves grant haste", () => {
    assert.ok(read("Thousand-Year Elixir").produces.has("haste.grant"));
    assert.ok(read("Lightning Greaves").produces.has("haste.grant"));
  });
  it("Ball Lightning and Rite of the Raging Storm make a creature die every turn (Kresh food)", () => {
    assert.ok(read("Ball Lightning").produces.has("creature.die"));
    assert.ok(read("Rite of the Raging Storm").produces.has("creature.die"));
  });
  it("fight spells are creature removal that makes a creature die", () => {
    for (const name of ["Prizefight", "Ulvenwald Tracker"]) {
      const s = read(name);
      assert.ok(s.roles.has("interaction"), `${name} is interaction`);
      assert.ok(s.produces.has("creature.die"), `${name} makes a creature die`);
    }
  });
  it("The Mimeoplasm's extra counters don't make it a counter-doubler deck", () => {
    assert.ok(!read("The Mimeoplasm").consumes.has("counter.any"));
    assert.ok(read("Hardened Scales").consumes.has("counter.any"));
  });
  it("Lord of Extinction counts cards in graveyards", () => {
    assert.ok(read("Lord of Extinction").consumes.has("graveyard.card"));
  });
  it("vanilla creatures are in the catalog (Yargle and Multani)", () => {
    assert.ok(catalog.byName.has("yargle and multani"));
  });
  it("Solemn's own ETB isn't an Impact Tremors-style payoff", () => {
    const s = read("Solemn Simulacrum");
    assert.ok(s.consumes.has("etb.self"));
    assert.ok(!s.consumes.has("creature.enter"));
    assert.ok(read("Impact Tremors").consumes.has("creature.enter"));
  });
});

describe("combo lines", () => {
  it("a line that needs an off-identity card isn't reported", async () => {
    const list =
      readFileSync(join(FIXTURE_DIR, "decks", "meren.txt"), "utf8") +
      "\n1 Karmic Guide\n1 Reveillark\n";
    const { deck } = await deckFromList(list);
    const j = judgeDeck(deck, catalog);
    assert.ok(
      !j.lines.some((l) => l.cards.includes("Karmic Guide") || l.cards.includes("Reveillark")),
    );
  });
});

/**
 * Rares's benchmark decks. "Good" should come back with slim-to-no changes, "bad" with a few real trims,
 * "ugly" with a lot of work and a direction.
 */
describe("benchmark: The Mimeoplasm (near-perfect)", () => {
  it("cuts almost nothing and suggests almost nothing", async () => {
    const j = await judge("mimeoplasm.txt");
    assert.ok(j.trim.length <= 1, `trim: ${j.trim.map((t) => t.name).join(", ")}`);
    assert.ok(j.grow.length <= 3, `grow: ${j.grow.map((g) => g.name).join(", ")}`);
    assert.match(j.template, /nothing to add/);
  });
  it("keeps the self-mill payoffs and Lightning Greaves", async () => {
    const cut = trimmed(await judge("mimeoplasm.txt"));
    for (const name of ["Lord of Extinction", "Lightning Greaves", "Anvil of Bogardan", "Hermit Druid", "Yargle and Multani"]) {
      assert.ok(!cut.has(name), `${name} should not be cut`);
    }
  });
  it("doesn't chase counter doublers off The Mimeoplasm's own counters", async () => {
    const grow = (await judge("mimeoplasm.txt")).grow.map((g) => g.name);
    assert.ok(!grow.includes("Hardened Scales") && !grow.includes("Doubling Season"), grow.join(", "));
  });
});

describe("benchmark: Kresh the Bloodbraided (needs trimming)", () => {
  it("cuts the symmetric draw that feeds the table", async () => {
    const cut = trimmed(await judge("kresh.txt"));
    assert.ok(cut.has("Howling Mine"));
    assert.ok(cut.has("Font of Mythos"));
  });
  it("keeps what feeds Kresh: fight spells, self-sacrificing hasters, Rite, and gear for a big Kresh", async () => {
    const cut = trimmed(await judge("kresh.txt"));
    for (const name of [
      "Rite of the Raging Storm",
      "Ball Lightning",
      "Hellspark Elemental",
      "Prizefight",
      "Pit Fight",
      "Ulvenwald Tracker",
      "Gimli's Reckless Might",
      "Shadowspear",
      "Sol Ring",
    ]) {
      assert.ok(!cut.has(name), `${name} should not be cut`);
    }
  });
  it("sees Kresh itself as the way the deck wins", async () => {
    assert.doesNotMatch((await judge("kresh.txt")).template, /Nothing here actually ends the game/);
  });
  it("doesn't suggest +1/+1 counter payoffs for counters that only go on Kresh", async () => {
    const grow = await judge("kresh.txt");
    assert.ok(!grow.grow.some((g) => /Pays off (?:\+1\/\+1 )?counters/.test(g.reason)), grow.grow.map((g) => g.reason).join("\n"));
  });
});

describe("benchmark: Cecily + Hargilde (a pile that needs direction)", () => {
  it("reads both partners' colors, so white cards are legal", async () => {
    const j = await judge("cecily.txt");
    assert.ok(!j.trim.some((t) => t.reason.startsWith("Legality")), j.trim.map((t) => t.name).join(", "));
  });
  it("cuts at least enough to get back to 100, starting with cards that fight the plan", async () => {
    const j = await judge("cecily.txt");
    const copies = j.trim.reduce((n, t) => n + (t.copies ?? 1), 0);
    assert.ok(copies >= 2);
    const cut = trimmed(j);
    assert.ok(cut.has("Charitable Levy"), "taxes Cecily's own spells");
    assert.ok(cut.has("Howling Mine"), "draws the table cards");
  });
  it("names surplus lands, weakest first, and never an MDFC spell", async () => {
    const j = await judge("cecily.txt");
    const lands = j.trim.filter((t) => /lands against a target/.test(t.reason));
    assert.ok(lands.length >= 2, j.trim.map((t) => t.name).join(", "));
    assert.ok(lands.some((t) => t.name === "Temple of the False God"));
    assert.ok(!j.trim.some((t) => t.name.startsWith("Sea Gate Restoration")));
    assert.ok(!lands.some((t) => /Sacred Foundry|Steam Vents|Watery Grave|Volcanic Island/.test(t.name)));
  });
  it("doesn't suggest discard outlets to a commander that wants a full hand", async () => {
    const grow = (await judge("cecily.txt")).grow.map((g) => g.name);
    assert.ok(!grow.includes("Faithless Looting"), grow.join(", "));
  });
});
