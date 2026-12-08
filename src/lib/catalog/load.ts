import { readDataFile } from "../server/data-files";
import type { Catalog, Line, SigCard } from "./types";

async function linesOf(file: string, optional = false): Promise<string[]> {
  const raw = await readDataFile(`catalog/built/${file}`);
  if (raw === null) {
    if (optional) return [];
    throw new Error(`data/catalog/built/${file} is missing`);
  }
  return raw.split(/\r?\n/).filter(Boolean);
}

let pending: Promise<Catalog> | null = null;

export function loadCatalog(): Promise<Catalog> {
  if (!pending)
    pending = read().catch((err) => {
      pending = null; // let the next request retry
      throw err;
    });
  return pending;
}

async function read(): Promise<Catalog> {
  const [cardLines, rulingLines, lineLines, tagLines] = await Promise.all([
    linesOf("cards.sig.jsonl"),
    linesOf("rulings.jsonl"),
    linesOf("lines.jsonl"),
    linesOf("tags.jsonl", true),
  ]);
  const cards = cardLines.map((line) => JSON.parse(line) as SigCard);
  const byName = new Map(cards.map((card) => [card.n.toLowerCase(), card]));
  const rulings = new Map<string, string[]>();
  for (const line of rulingLines) {
    const row = JSON.parse(line) as { id: string; c: string[] };
    rulings.set(row.id, row.c);
  }
  const lines = lineLines.map((line) => JSON.parse(line) as Line);
  const tags = new Map<string, string[]>();
  for (const line of tagLines) {
    const row = JSON.parse(line) as { n: string; tags: string[] };
    tags.set(row.n.toLowerCase(), row.tags);
  }
  return { cards, byName, rulings, lines, tags };
}
