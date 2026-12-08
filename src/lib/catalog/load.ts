import { createReadStream, existsSync } from "node:fs";
import { createInterface } from "node:readline";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Catalog, Line, SigCard } from "./types";

const built = join(dirname(fileURLToPath(import.meta.url)), "../../../data/catalog/built");

async function linesOf(file: string, optional = false): Promise<string[]> {
  const out: string[] = [];
  if (optional && !existsSync(join(built, file))) return out;
  const rl = createInterface({ input: createReadStream(join(built, file)), crlfDelay: Infinity });
  for await (const line of rl) if (line) out.push(line);
  return out;
}

let pending: Promise<Catalog> | null = null;

export function loadCatalog(): Promise<Catalog> {
  if (!pending) pending = read();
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
