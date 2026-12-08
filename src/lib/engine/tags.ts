/**
 * Scryfall Tagger oracle tags → engine signals.
 *
 * Tagger is a community project that labels what each card *does* (searchable on Scryfall
 * as `otag:`). `scripts/ingest-tags.ts` pulls every card for every tag listed here into
 * `data/catalog/built/tags.jsonl`, so the engine knows secondary uses for the whole catalog,
 * including cards nobody has pasted yet. The regex parser stays as the fallback.
 *
 * Several concepts list more than one spelling: Tagger's names aren't documented anywhere,
 * so the harvest tries them all and `tags.report.json` shows which ones actually exist.
 * Prune the zeros after a run.
 */
export type TagSignals = {
  produces?: string[];
  consumes?: string[];
  implicit?: string[];
  roles?: string[];
};

const PROTECTION: TagSignals = { roles: ["protection"] };
const REMOVAL: TagSignals = { produces: ["removal"], roles: ["interaction"] };
const WIPE: TagSignals = { produces: ["wipe"], roles: ["interaction"] };
const RAMP: TagSignals = { produces: ["mana"], roles: ["ramp"] };
const DRAW: TagSignals = { produces: ["draw"], roles: ["draw"] };
const SAC_OUTLET: TagSignals = { produces: ["sacrifice.creature", "graveyard.creature"] };
const FLICKER: TagSignals = { produces: ["flicker", "creature.enter"], roles: ["protection"] };
const REANIMATE: TagSignals = {
  produces: ["creature.enter", "graveyard.leave"],
  consumes: ["graveyard.creature"],
};
const TOKENS: TagSignals = { produces: ["token.create"] };

export const TAG_SIGNALS: Record<string, TagSignals> = {
  // keep your stuff alive
  "gives-hexproof": PROTECTION,
  "gives-indestructible": PROTECTION,
  "gives-shroud": PROTECTION,
  "gives-protection": PROTECTION,
  "gives-ward": PROTECTION,
  "protects-creature": PROTECTION,
  "protects-permanent": PROTECTION,
  phasing: PROTECTION,
  "regenerates-other": PROTECTION,
  fog: PROTECTION,
  flicker: FLICKER,
  blink: FLICKER,
  "flicker-self": FLICKER,
  // sacrifice
  "sacrifice-outlet": SAC_OUTLET,
  "free-sacrifice-outlet": SAC_OUTLET,
  "sac-outlet": SAC_OUTLET,
  "death-trigger": { consumes: ["creature.die"] },
  "blood-artist-ability": { consumes: ["creature.die"], produces: ["life.lose", "life.gain"] },
  // ETB value
  "trigger-doubler": { consumes: ["creature.enter"] },
  "etb-other-creature": { consumes: ["creature.enter"] },
  // interaction
  removal: REMOVAL,
  "creature-removal": REMOVAL,
  "removal-creature": REMOVAL,
  "artifact-removal": REMOVAL,
  "removal-artifact": REMOVAL,
  "enchantment-removal": REMOVAL,
  "removal-enchantment": REMOVAL,
  "planeswalker-removal": REMOVAL,
  "removal-planeswalker": REMOVAL,
  "spot-removal": REMOVAL,
  sweeper: WIPE,
  "board-wipe": WIPE,
  counterspell: { produces: ["counterspell"], roles: ["interaction"] },
  "graveyard-hate": { roles: ["interaction"] },
  // resources
  ramp: RAMP,
  "mana-rock": RAMP,
  "mana-dork": RAMP,
  "land-ramp": { produces: ["tutor.land"], roles: ["ramp"] },
  "extra-land": { produces: ["land.enter"], roles: ["ramp"] },
  ritual: RAMP,
  "card-advantage": DRAW,
  draw: DRAW,
  "pure-draw": DRAW,
  "repeatable-draw": DRAW,
  "draw-engine": DRAW,
  cantrip: DRAW,
  tutor: { produces: ["tutor"], roles: ["tutor"] },
  "discard-outlet": { produces: ["discard", "discard.self", "graveyard.card"] },
  loot: { produces: ["draw", "discard", "discard.self", "graveyard.card"] },
  rummage: { produces: ["draw", "discard", "discard.self", "graveyard.card"] },
  // graveyard
  reanimate: REANIMATE,
  "reanimate-creature": REANIMATE,
  "mass-reanimation": REANIMATE,
  recursion: { produces: ["graveyard.leave"] },
  "self-mill": { produces: ["mill", "graveyard.card"] },
  mill: { produces: ["mill", "graveyard.card"] },
  // bodies and stuff
  "repeatable-token-generator": TOKENS,
  "repeatable-creature-tokens": TOKENS,
  "repeatable-artifact-tokens": TOKENS,
  "repeatable-noncreature-tokens": TOKENS,
  "army-in-a-can": TOKENS,
  "token-doubler": { consumes: ["token.create"] },
  "repeatable-treasures": { produces: ["token.treasure", "token.create", "mana"] },
  clone: { produces: ["clone"] },
  "copy-spell": { produces: ["spell.copy"] },
  untapper: { produces: ["untap"] },
  lifegain: { produces: ["life.gain"] },
  "extra-turn": { produces: ["extra.turn"] },
  "extra-combat": { produces: ["extra.combat"] },
  // "counters-matter" left out on purpose: Tagger puts experience/energy (player) counters under it,
  // which made Meren look like a proliferate deck.
  "repeatable-proliferate": { produces: ["counter.proliferate"] },
  "pseudo-proliferate": { produces: ["counter.proliferate"] },
};

/** Fold Tagger tags into a card's signal sets. Unknown tags are ignored. */
export function applyTags(
  tags: readonly string[] | undefined,
  into: { produces: Set<string>; consumes: Set<string>; implicit: Set<string>; roles: Set<string> },
) {
  for (const tag of tags ?? []) {
    const link = TAG_SIGNALS[tag];
    if (!link) continue;
    for (const e of link.produces ?? []) into.produces.add(e);
    for (const e of link.consumes ?? []) into.consumes.add(e);
    for (const e of link.implicit ?? []) into.implicit.add(e);
    for (const e of link.roles ?? []) into.roles.add(e);
  }
  // A tag can say "this is removal" about a flicker card that exiles opponents' stuff too.
  // Keep both reads: Tagger is the community's call, the regex is the fallback.
}
