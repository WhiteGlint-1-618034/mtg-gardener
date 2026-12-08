export type SigCard = {
  id: string;
  n: string;
  t: string;
  o: string;
  ci: string[];
  cmc: number;
  mc: string;
  kw: string[];
  pw: string | null;
  tu: string | null;
  leg: "legal" | "banned";
  rel: string | null;
  prod: string[];
  /** EDHREC rank from Scryfall (1 = most played); null for unranked cards. */
  er?: number | null;
  p: string[];
  c: string[];
  i: string[];
  r: string[];
  ty: string[];
  /** Scryfall Tagger oracle tags (merged in by scripts/index-signals.ts). */
  tg?: string[];
};

export type Line = {
  cards: string[];
  produces: string[];
  commander?: string;
};

export type Catalog = {
  cards: SigCard[];
  byName: Map<string, SigCard>;
  rulings: Map<string, string[]>;
  lines: Line[];
  /** Tagger tags by lowercased card name, for cards in the pasted deck. */
  tags: Map<string, string[]>;
};
