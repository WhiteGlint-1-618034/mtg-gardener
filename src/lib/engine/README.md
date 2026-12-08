# Engine: how the Gardener reads a card

Two files do the work:

- **`parse.ts`** turns one card's oracle text, type line and keywords into **signals**.
- **`score.ts`** compares every card's signals with the commander's and the rest of the list,
  and gives each card an engine score plus the human-readable reasons ("factors").

`preferences.ts` then tilts those scores by what you said on the intake form.

## Signals

`parseCard(card)` returns sets of short event tags:

| Set                           | Meaning                                   | Example                                                 |
| ----------------------------- | ----------------------------------------- | ------------------------------------------------------- |
| `produces`                    | Things this card makes happen             | `sacrifice.creature`, `token.create`, `draw`, `removal` |
| `consumes`                    | Things this card triggers off or spends   | `creature.die`, `land.enter`, `spell.cast`              |
| `implicit`                    | What the card _is_, for cards that care   | `be.artifact`, `creature.power4`, `flying`              |
| `roles`                       | Deck-building buckets                     | `draw`, `ramp`, `interaction`, `tutor`                  |
| `types`, `keywords`, `tribes` | Straight off the type line / keyword list |                                                         |

How it gets there:

1. Keywords map through two tables, `KEYWORD_LINKS` and `ABILITY_CONSUMES`.
2. Each oracle line is split into trigger (`When/Whenever/At …, effect`), activated
   (`cost: effect`) or static, and each half goes through `usedAndMade()`, a long list of regexes.
3. A few whole-card passes add roles (`ramp`, `draw`, `interaction`…) and fast-mana detection.

## Scoring (short version)

For each card, `readDeck()` adds points when:

- it **produces** something the commander **consumes** (+90, marks the card vital),
- it **consumes** something the commander **produces** (+80, vital),
- it shares the commander's trigger (+42), or links to something 4+ other cards care about (+12–16),
- it's part of a real tribe, keyword motif, named-card pair, or fills a short role (draw/ramp/removal).

A card with no factors at all gets −45, which is how it ends up as a trim candidate.

## Reading more than one use

The parser used to read each card for **one** primary use, so a card quietly doing three jobs
got credit for one (or none). `misreads.test.ts` pins down the fixes so they stay fixed:

- **The Guardian of Forever** is a sac outlet ("another _nontoken_ creature"), re-triggers ETBs
  (the card comes back at end step) and is **protection** (sac in response to removal).
- **Flicker** (Ephemerate, Momentary Blink, Restoration Angel, Conjurer's Closet) produces
  `flicker` + `creature.enter` and the `protection` role, and is no longer read as removal.
- A **`protection` role** covers cards that keep your own stuff alive: granting
  hexproof/indestructible/shroud, phasing out, flicker, or bringing a permanent back after it
  dies / is exiled / is sacrificed. Self-recursion reminder text (persist, undying) doesn't count.
  `score.ts` credits it when the list is short on protection, and `judge.ts` treats it as a job.

Regex will always miss things. The next step is to merge in community function tags (Scryfall
Tagger) so every card in the catalog, not just ones already pasted, carries its secondary uses.

Any parser change should keep `golden.test.ts` passing (or update the snapshot on purpose), and
should be followed by `npm run catalog:signals` so the catalog's precomputed signals match.
