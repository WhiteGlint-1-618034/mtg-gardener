# The Gardener (MTG Gardener)

A deck doctor for Magic: The Gathering, built mostly for Commander (EDH). Paste a list, pick a
job (trim, grow, fix the manabase, and so on), and the Gardener reads every card, works out what
the deck is trying to do, and tells you what to cut and what to add.

Originally built in Grok's App Builder, so some scaffolding from that template is still around
(see [Leftovers](#leftovers-from-the-app-builder-template)).

## Quick start

```bash
npm ci
npm run dev        # http://localhost:8080
npm test           # app + script tests (see Testing)
npm run typecheck
```

Node 22+ is required (tests rely on `--experimental-strip-types`).

### Environment

| Variable       | What it does                                                                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `XAI_API_KEY`  | Optional. If set, the "tend" step asks Grok (`grok-3`) to write the roast/diagnosis paragraph. Without it, everything still works and the rules engine writes the verdicts. |
| `DATABASE_URL` | Optional, unused while auth is off (`.grok/app-env.json` has `VITE_AUTH_ENABLED: false`).                                                                                   |

Decks and settings live in the browser (zustand + localStorage). There is no server-side storage.

## Deploying

The live app is <https://mtg-gardener.grok.me/>, published from Grok's App Builder. **Pushing
to `main` does not update it.** The flow is:

1. Changes land on `main` in this repo.
2. Pull them into the Grok App Builder workspace.
3. Publish from Grok.

Server code that needs files from `data/` (rules text, card catalog) must read them through
`src/lib/server/data-files.ts`. The deployed build doesn't ship the `data/` folder, so that
helper has Vite bundle those files into the server; a plain `readFileSync` works in dev and
then fails live with `ENOENT`.

## How a deck gets read

```
paste list ─► parse-deck.ts ─► resolveCardNames (Scryfall) ─► Deck in the store
                                                                 │
          fetchCommanderMeta (EDHREC: popular / new cards) ◄─────┤
                                                                 ▼
                                tendDeck (src/lib/server/mtg.ts)
                                   │
                                   ├─ judgeDeck (src/lib/catalog/judge.ts)
                                   │     ├─ readDeck   (engine/score.ts)   card ↔ card ↔ commander links
                                   │     │     └─ parseCard (engine/parse.ts)  oracle text ─► signals
                                   │     ├─ tiltRead   (engine/preferences.ts)  intake preferences
                                   │     ├─ scaffoldOf (layers/scaffold.ts)  what holds the deck up
                                   │     ├─ templateOf (catalog/template.ts)  draw/ramp/removal/wipe/win counts
                                   │     └─ local catalog (data/catalog/built)  combos ("lines") + adds
                                   │
                                   └─ optional Grok call: writes the prose only.
                                      Cuts and adds are already decided by the rules graph.
```

Important: **the cuts and adds come from the rule-based engine, not the LLM.** The Grok prompt is
told it "may not invent different cuts or adds". So if recommendations are off, the place to look
is `src/lib/engine/parse.ts` (how a card is read) and `src/lib/engine/score.ts` (how links are
weighted). See [`src/lib/engine/README.md`](src/lib/engine/README.md).

## Where things live

| Path                        | What                                                                           |
| --------------------------- | ------------------------------------------------------------------------------ |
| `src/components/`           | UI: intake form, deck list, the "spine" (job tabs), mana panel, card hover     |
| `src/lib/store.ts`          | App state (zustand, persisted to localStorage) and the tend flow               |
| `src/lib/server/mtg.ts`     | Server functions: Scryfall lookup, EDHREC meta, `tendDeck`, optional Grok call |
| `src/lib/engine/`           | **The card reader and scorer.** Start here for recommendation quality          |
| `src/lib/catalog/`          | Deck judgment on top of the engine, plus the local card catalog loader         |
| `src/lib/layers/`           | Scaffold (what the deck stands on) and oracle fact grounding                   |
| `src/lib/rules/`            | Comprehensive Rules lookups (`data/rules/MagicCompRules.txt`)                  |
| `src/lib/manabase.ts`       | Land count, colour sources, taplands, utility lands ("soil")                   |
| `src/lib/infer.ts`          | Lanes (voltron, wide, combo…), role counts, swap pairing                       |
| `data/catalog/`             | Local card catalog built from Scryfall + Commander Spellbook. See its README   |
| `scripts/ingest-catalog.py` | Rebuilds `data/catalog/built` from the raw dumps                               |
| `scripts/index-signals.ts`  | Re-runs the parser over the catalog into `cards.sig.jsonl`                     |

## Testing

| Command                      | Runs                                                                                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm test`                   | `test:app` + `test:scripts`. Run before pulling into Grok (no CI)                                                                          |
| `npm run test:app`           | Every `src/**/*.test.ts`: engine, trim, manabase, judge, layers, rules, plus template auth/app-data tests                                  |
| `npm run test:engine`        | Just the engine tests (fast loop while working on the parser)                                                                              |
| `npm run test:golden:update` | Rewrites the parser snapshot after an intentional change. Review the diff!                                                                 |
| `npm run test:scripts`       | Build/preview script tests from the template                                                                                               |
| `npm run test:grok-pwa`      | Grok PWA template tests. 8 of them fail because this app overrides the template's default title/OG tags, so they're kept out of `npm test` |

The TypeScript tests run on Node's built-in runner with type stripping. Because the source uses
extensionless imports (`./parse`, `@/lib/…`) like a bundler would, `scripts/test/ts-resolve.mjs`
adds a tiny resolve hook so plain Node can find the files. No extra dependency needed.

### Engine regression tests

- `src/lib/engine/golden.test.ts`: parses ~50 real cards (`src/lib/engine/fixtures/cards.json`)
  and compares the result to `fixtures/signals.golden.json`. Any change in how a card is read
  shows up as a failing test with a diff. If the change is intended, run
  `npm run test:golden:update` and commit the new snapshot with the parser change.
- `src/lib/engine/misreads.test.ts`: cards the engine reads too narrowly today, like
  The Guardian of Forever (it's a sac outlet, an ETB re-trigger _and_ protection, but the
  parser currently reads nothing off it). Known gaps are marked `todo`: they show up in the
  output without failing the run. When the parser learns one, drop the `todo` and it becomes
  a real regression test.

- `src/lib/engine/decks.test.ts`: whole 100-card decks from `src/lib/engine/fixtures/decks/`
  run through the real catalog and judge. Includes Rares's three benchmarks:
  `mimeoplasm.txt` (near-perfect: slim-to-no changes), `kresh.txt` (needs trimming) and
  `cecily.txt` (a partner pile that needs direction). Each assertion is a call a strong
  player would make about that deck. To eyeball a deck the way the app would judge it:
  `node --experimental-strip-types --import ./scripts/test/ts-resolve.mjs scripts/review/review-deck.ts src/lib/engine/fixtures/decks/kresh.txt`.
  Fixtures go through the app's own intake parser, so any paste format the app accepts works.

To add a card: append it to `fixtures/cards.json` (same short keys as the catalog: `n`, `t`, `o`,
`ci`, `cmc`, `mc`, `kw`, `pw`, `tu`), run `npm run test:golden:update`, and write any
"it should also read as…" expectations in `misreads.test.ts`.

## Leftovers from the App Builder template

Not used by the Gardener, safe to ignore (and good cleanup candidates later):
`src/lib/multiplayer/` (WebRTC), `src/lib/auth/` + `migrations/auth` (auth is off), `.grok/skills/`
(App Builder agent skills), `src/lib/preview-*` and `server/middleware/grok-pwa.ts` (Grok preview
hosting), `AGENTS.md` / `AGENTS.project.md` (prompts for the App Builder agent, not project docs),
`artifacts/`, `screenshots/`, `.vercel/output` (a committed build).
