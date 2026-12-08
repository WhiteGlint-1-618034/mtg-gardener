/**
 * Run a real decklist through the whole engine, offline, the way the server would.
 *   node --experimental-strip-types --import ./scripts/test/ts-resolve.mjs scripts/review/review-deck.ts src/lib/engine/fixtures/decks/meren.txt
 */
import { readFileSync } from "node:fs";
import { loadCatalog } from "../../src/lib/catalog/load.ts";
import { judgeDeck } from "../../src/lib/catalog/judge.ts";
import { readDeck } from "../../src/lib/engine/score.ts";
import { detectCommander } from "../../src/lib/categories.ts";
import { parseDeckList } from "../../src/lib/parse-deck.ts";
import { analyzeSoil } from "../../src/lib/manabase.ts";
import { EMPTY_PACKET, type CachedCard, type Deck, type DeckEntry } from "../../src/lib/types.ts";
import type { SigCard } from "../../src/lib/catalog/types.ts";

export function cardOf(c: SigCard, tags?: string[]): CachedCard {
  return {
    oracleId: c.id,
    name: c.n,
    typeLine: c.t,
    oracleText: c.o,
    manaCost: c.mc,
    cmc: c.cmc,
    colors: c.ci,
    colorIdentity: c.ci,
    producedMana: c.prod,
    keywords: c.kw,
    power: c.pw,
    toughness: c.tu,
    legalities: { commander: c.leg },
    image: null,
    imageBack: null,
    releasedAt: c.rel,
    usd: null,
    tags,
  };
}

export async function deckFromList(text: string): Promise<{ deck: Deck; missing: string[] }> {
  const catalog = await loadCatalog();
  const byFront = new Map<string, SigCard>();
  for (const c of catalog.cards)
    if (c.n.includes(" // ")) byFront.set(c.n.split(" // ")[0]!.toLowerCase(), c);
  const entries: DeckEntry[] = [];
  const cards: Record<string, CachedCard> = {};
  const missing: string[] = [];
  // Same intake parser the app uses, so fixtures double as intake-format tests.
  for (const e of parseDeckList(text)) {
    const key = e.name.toLowerCase();
    const sig = catalog.byName.get(key) ?? byFront.get(key);
    if (!sig) {
      missing.push(e.name);
      continue;
    }
    cards[sig.n.toLowerCase()] = cardOf(sig, catalog.tags.get(sig.n.toLowerCase()));
    entries.push({ ...e, name: sig.n });
  }
  const commander = detectCommander(entries, cards);
  const deck: Deck = {
    id: "review",
    name: commander ?? "deck",
    short: "REV",
    createdAt: 0,
    rawList: text,
    entries,
    cards,
    unresolved: missing,
    commanderName: commander,
    format: "commander",
    packet: { ...EMPTY_PACKET },
    analysis: null,
    soil: null,
  };
  return { deck, missing };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2]!;
  const { deck, missing } = await deckFromList(readFileSync(file, "utf8"));
  const total = deck.entries.reduce((n, e) => n + e.count, 0);
  console.log(
    `# ${deck.commanderName}  (${total} cards${missing.length ? `, missing: ${missing.join(", ")}` : ""})`,
  );
  const read = readDeck(deck)!;
  console.log(`weight: ${read.weight}`);
  console.log(`commander consumes: ${[...(read.commander?.consumes ?? [])].join(", ")}`);
  console.log(`commander produces: ${[...(read.commander?.produces ?? [])].join(", ")}`);
  const soil = analyzeSoil(deck.entries, deck.cards, "commander");
  console.log(
    `\n## soil: ${soil.landCount} lands (target ${soil.targetMin}-${soil.targetMax}); ${soil.rationale ?? ""}`,
  );
  console.log(
    `taplands ${(soil.taplands ?? []).join(", ")}; holes ${(soil.colorHoles ?? []).join("; ")}`,
  );
  const j = judgeDeck(deck, await loadCatalog());
  console.log(`\n## template: ${j.template}`);
  console.log(`\n## trim (${j.trim.length})`);
  for (const t of j.trim)
    console.log(`- ${t.name}${t.replaceWith ? ` → ${t.replaceWith}` : ""}: ${t.reason}`);
  console.log(`\n## grow (${j.grow.length})`);
  for (const g of j.grow) console.log(`- ${g.name}: ${g.reason}`);
  console.log(`\n## lines (${j.lines.length})`);
  for (const l of j.lines.slice(0, 8))
    console.log(`- ${l.cards.join(" + ")} → ${l.produces.join(", ")}`);
  console.log(`\n## lowest engine scores`);
  for (const r of read.rows.filter((r) => !r.land).slice(0, 15))
    console.log(`- ${r.engineScore} ${r.card.name}: ${r.factors.slice(0, 3).join("; ")}`);
}
