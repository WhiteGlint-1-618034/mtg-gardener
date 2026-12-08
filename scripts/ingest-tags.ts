/**
 * Harvest Scryfall Tagger oracle tags for every tag in src/lib/engine/tags.ts.
 *
 *   npm run catalog:tags      (then npm run catalog:signals)
 *
 * Writes data/catalog/built/tags.jsonl ({ n, tags } per card) and tags.report.json (cards per
 * tag; 0 means Tagger has no tag by that name). Run it locally; it takes a few minutes.
 * Scryfall asks for a User-Agent, an Accept header, and no more than ~10 requests a second.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TAG_SIGNALS } from "../src/lib/engine/tags.ts";

const built = fileURLToPath(new URL("../data/catalog/built/", import.meta.url));
const HEADERS = { "User-Agent": "mtg-gardener-catalog/1.0", Accept: "application/json" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Page = {
  data?: { name: string }[];
  has_more?: boolean;
  next_page?: string;
  object: string;
  details?: string;
};

async function get(url: string): Promise<Page | null> {
  for (let attempt = 0; attempt < 8; attempt++) {
    await sleep(150);
    const res = await fetch(url, { headers: HEADERS });
    if (res.status === 404) return null; // no cards with this tag
    if (res.status === 429 || res.status >= 500) {
      await sleep(
        Number(res.headers.get("retry-after")) * 1000 || 2000 * 2 ** Math.min(attempt, 4),
      );
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} for ${url}: ${await res.text()}`);
    return (await res.json()) as Page;
  }
  throw new Error(`gave up on ${url}`);
}

const byCard = new Map<string, Set<string>>();
const report: Record<string, number> = {};

for (const tag of Object.keys(TAG_SIGNALS)) {
  let url: string | undefined =
    `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`otag:${tag}`)}&unique=cards`;
  let count = 0;
  while (url) {
    const page = await get(url);
    if (!page) break;
    for (const card of page.data ?? []) {
      const set = byCard.get(card.name) ?? new Set<string>();
      set.add(tag);
      byCard.set(card.name, set);
      count++;
    }
    url = page.has_more ? page.next_page : undefined;
  }
  report[tag] = count;
  console.log(`${tag.padEnd(32)} ${count}`);
}

const rows = [...byCard.entries()]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([n, tags]) => JSON.stringify({ n, tags: [...tags].sort() }));
writeFileSync(`${built}tags.jsonl`, rows.join("\n") + "\n");
writeFileSync(`${built}tags.report.json`, JSON.stringify(report, null, 1) + "\n");
const missing = Object.entries(report)
  .filter(([, n]) => n === 0)
  .map(([t]) => t);
console.log(
  `tagged ${rows.length} cards; ${missing.length} tag names found nothing: ${missing.join(", ")}`,
);
