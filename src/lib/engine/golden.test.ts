/**
 * Golden regression test for the card parser.
 *
 * Every card in fixtures/cards.json is parsed and compared with fixtures/signals.golden.json.
 * Any change to what the engine "reads" off a card shows up here as a diff, on purpose:
 * when you improve the parser, look at the diff, make sure every change is one you meant,
 * then refresh the snapshot with:
 *
 *   npm run test:golden:update
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { parseCard, type Signals } from "./parse.ts";
import { FIXTURE_DIR, fixtureCards } from "./fixtures/load.ts";

const GOLDEN = join(FIXTURE_DIR, "signals.golden.json");

function flatten(s: Signals) {
  const sorted = (set: Set<string>) => [...set].sort();
  return {
    produces: sorted(s.produces),
    consumes: sorted(s.consumes),
    implicit: sorted(s.implicit),
    roles: sorted(s.roles),
    types: sorted(s.types),
    keywords: sorted(s.keywords),
    tribes: sorted(s.tribes),
  };
}

const actual: Record<string, ReturnType<typeof flatten>> = {};
for (const card of fixtureCards()) actual[card.name] = flatten(parseCard(card));

if (process.env.UPDATE_GOLDEN === "1" || !existsSync(GOLDEN)) {
  writeFileSync(GOLDEN, JSON.stringify(actual, null, 1) + "\n");
}

const golden = JSON.parse(readFileSync(GOLDEN, "utf8")) as typeof actual;

for (const name of Object.keys(actual)) {
  it(`parse snapshot: ${name}`, () => {
    assert.deepEqual(actual[name], golden[name], `${name} reads differently than the snapshot`);
  });
}

it("snapshot has no stale cards", () => {
  assert.deepEqual(Object.keys(golden).sort(), Object.keys(actual).sort());
});
