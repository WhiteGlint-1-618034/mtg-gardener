/**
 * Intake formats people actually paste. The TappedOut sample is copied from Rares's benchmark decks.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDeckList } from "./parse-deck.ts";

const TAPPEDOUT = `Ugly:
Commanders
Cecily, Haunted Mage 
Hargilde, Kindly Runechanter 

* [1x](https://tappedout.net/mtg-decks/spellengine/#) [Ancient Tomb](https://tappedout.net/mtg-card/ancient-tomb/)
* [2x](https://tappedout.net/mtg-decks/spellengine/#) [Island](https://tappedout.net/mtg-card/island/)
* [7x](https://tappedout.net/mtg-decks/4-fighting-round-the-world/#) [Snow-Covered Forest](https://tappedout.net/mtg-card/snow-covered-forest/)
* [1x](https://tappedout.net/mtg-decks/spellengine/#) [Primal Amulet](https://tappedout.net/mtg-card/primal-amulet/)  [Flip](https://tappedout.net/mtg-card/primal-wellspring/)
* [1x](https://tappedout.net/mtg-decks/4-fighting-round-the-world/#) [Henzie "Toolbox" Torre](https://tappedout.net/mtg-card/henzie-toolbox-torre/)
`;

describe("parseDeckList: TappedOut markdown export", () => {
  const entries = parseDeckList(TAPPEDOUT);
  const byName = new Map(entries.map((e) => [e.name, e]));

  it("reads both partners under a Commanders header with no counts", () => {
    assert.deepEqual(
      entries.filter((e) => e.zone === "commander").map((e) => e.name),
      ["Cecily, Haunted Mage", "Hargilde, Kindly Runechanter"],
    );
  });
  it("puts the list after the blank line in the main deck, not the command zone", () => {
    assert.equal(byName.get("Ancient Tomb")?.zone, "main");
  });
  it("strips the links and keeps multi-copy counts", () => {
    assert.equal(byName.get("Island")?.count, 2);
    assert.equal(byName.get("Snow-Covered Forest")?.count, 7);
  });
  it("drops the Flip link of a double-faced card", () => {
    assert.ok(byName.has("Primal Amulet"));
    assert.ok(![...byName.keys()].some((n) => /flip|wellspring/i.test(n)));
  });
  it("keeps quotes in names", () => {
    assert.ok(byName.has('Henzie "Toolbox" Torre'));
  });
  it("ignores section labels like 'Ugly:'", () => {
    assert.ok(!byName.has("Ugly:"));
    assert.equal(entries.length, 7);
  });
});

describe("parseDeckList: other formats still work", () => {
  it("Commander: inline line", () => {
    const entries = parseDeckList("Commander: Meren of Clan Nel Toth\n1 Sol Ring");
    assert.deepEqual(entries[0], { count: 1, name: "Meren of Clan Nel Toth", zone: "commander" });
    assert.equal(entries[1]?.zone, "main");
  });
  it("Moxfield-style sections", () => {
    const entries = parseDeckList("Commander (1)\n1 Atraxa, Praetors' Voice\n\nCreatures (1)\n1x Birds of Paradise");
    assert.equal(entries.find((e) => e.name === "Atraxa, Praetors' Voice")?.zone, "commander");
    assert.equal(entries.find((e) => e.name === "Birds of Paradise")?.zone, "main");
  });
});
