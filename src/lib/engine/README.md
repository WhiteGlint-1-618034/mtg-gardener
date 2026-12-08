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

## Known blind spots

The parser is regex-first and reads each card for **one** primary use. That's why
recommendations go wrong: a card that's quietly doing three jobs only gets credit for one (or
none). `misreads.test.ts` collects concrete cases, for example:

- **The Guardian of Forever** reads as a 0/6 defender with _no_ signals. "Sacrifice another
  _nontoken_ creature" slips past the sacrifice regex, and "return that card to the battlefield"
  has no type word, so the ETB re-trigger is lost too. Its protection use (sac in response to
  exile/removal, back at end step) has no tag at all.
- **Flicker** (Ephemerate, Momentary Blink, Restoration Angel) reads as _removal_, because
  "exile target" always means removal to the parser.
- There's no `protection` role, so Teferi's Protection, Heroic Intervention, Lightning Greaves,
  Selfless Spirit, Feign Death etc. score as "does nothing for this deck".

Any parser change should keep `golden.test.ts` passing (or update the snapshot on purpose).
