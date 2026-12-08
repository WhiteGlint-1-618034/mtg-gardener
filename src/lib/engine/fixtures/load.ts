import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { CachedCard } from "../../types.ts";

/** Same short keys as data/catalog/built/cards.jsonl. */
type FixtureRow = {
  n: string;
  t: string;
  o: string;
  ci: string[];
  cmc: number;
  mc: string;
  kw: string[];
  pw: string | null;
  tu: string | null;
};

export const FIXTURE_DIR = dirname(fileURLToPath(import.meta.url));

export function fixtureCards(): CachedCard[] {
  const rows = JSON.parse(readFileSync(join(FIXTURE_DIR, "cards.json"), "utf8")) as FixtureRow[];
  return rows.map((row) => ({
    oracleId: row.n,
    name: row.n,
    typeLine: row.t,
    oracleText: row.o,
    manaCost: row.mc,
    cmc: row.cmc,
    colors: row.ci,
    colorIdentity: row.ci,
    producedMana: [],
    keywords: row.kw,
    power: row.pw,
    toughness: row.tu,
    legalities: { commander: "legal" },
    image: null,
    imageBack: null,
    releasedAt: null,
    usd: null,
  }));
}

export function fixtureCard(name: string): CachedCard {
  const hit = fixtureCards().find((c) => c.name === name);
  if (!hit) throw new Error(`no fixture card named ${name}`);
  return hit;
}
