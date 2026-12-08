import type { EngineRead, EngineRow } from "../engine/score";
import type { Tilted } from "../engine/preferences";
import type { CachedCard, DeckLine } from "../types";
import { oracleLine, readOracle, type OracleFacts } from "./oracle";

export type EdgeKind = "enables" | "line" | "redundant" | "conflicts" | "none";

export type ScaffoldEdge = {
  kind: EdgeKind;
  with: string;
  note: string;
};

export type ScaffoldCard = {
  name: string;
  zone: string;
  link: number;
  facts: OracleFacts;
  edges: ScaffoldEdge[];
};

function conflicts(row: EngineRow, read: EngineRead) {
  const text = row.card.oracleText.toLowerCase();
  const wantsYard = [...(read.commander?.consumes ?? [])].some((e) => e.startsWith("graveyard."));
  if (wantsYard && /exile (all|each|target|any number).{0,40}graveyard|cards from graveyards? can't/.test(text)) {
    return "Oracle exiles or locks the graveyard this commander spends";
  }
  if (read.commander?.consumes.has("spell.cast") && /players can't cast|can't cast more than one/.test(text)) {
    return "Oracle stops the spells this commander spends";
  }
  // Symmetric gifts: Howling Mine and Font of Mythos draw every opponent cards too.
  // Only a deck that punishes opponents for drawing (Nekusar-style) wants that.
  const punishesDraw = [...read.rows].some((r) => /whenever an opponent draws|whenever a player draws/.test(r.card.oracleText.toLowerCase()));
  const wheelsIntoYard = /discard/.test(text) && [...(read.commander?.consumes ?? [])].some((e) => e.startsWith("graveyard."));
  if (!punishesDraw && !wheelsIntoYard && /(?:each player|that player|each opponent) draws? (?:an additional|two additional|\w+ additional|a card)/.test(text) && !/you draw/.test(text)) {
    return "Oracle draws every opponent cards too, so it helps the table as much as you";
  }
  // A tax on your own spells in a deck that lives on casting them (Charitable Levy under Cecily).
  if (
    (read.commander?.consumes.has("spell.cast") || read.commander?.consumes.has("spell.cast.noncreature")) &&
    /^(?:noncreature |instant and sorcery |artifact |)spells cost \{\d\} more/m.test(text)
  ) {
    return "Oracle taxes your own spells, and this commander wants you casting them";
  }
  return null;
}

function roleOf(row: EngineRow) {
  if (row.land) return "land"; // a fetchland "searches", but it's a land, not a ramp spell
  if (row.signals.produces.has("wipe")) return "wipe";
  for (const role of ["draw", "ramp", "interaction", "tutor", "protection"] as const) {
    if (row.signals.roles.has(role)) return role;
  }
  if (row.signals.produces.has("wipe")) return "wipe";
  if (row.land) return "land";
  return null;
}

/** The creature type the commander cares about, if the list actually runs it (6+ cards). */
export function commanderTribe(read: EngineRead, commander?: CachedCard | null): string | null {
  if (!commander) return null;
  const text = commander.oracleText.toLowerCase();
  const counts = new Map<string, number>();
  for (const row of read.rows) for (const t of row.signals.tribes) counts.set(t, (counts.get(t) ?? 0) + 1);
  const ranked = [...counts.entries()].filter(([, n]) => n >= 6).sort((a, b) => b[1] - a[1]);
  for (const [t] of ranked) {
    if (new RegExp(`\\b${t}s?\\b`).test(text)) return t;
  }
  return null;
}

/**
 * How many of a role a normal 100-card pile wants before extra copies are actually redundant.
 * Ten rocks isn't redundancy, it's a mana base. Only past these counts does "same job" mean cuttable.
 */
// Events so common that "pays off" them says nothing (every deck draws and makes mana).
const WEAK_PAYOFF = new Set(["draw", "mana", "damage", "life.gain", "life.lose", "creature.attack", "permanent.enter"]);

const ROLE_ROOM: Record<string, number> = { ramp: 16, draw: 15, interaction: 15, tutor: 6, wipe: 4, protection: 8 };

const ROLE_LINE: Record<string, RegExp> = {
  ramp: /\badd\b|search your library for [^.]*land|lands? you control/i,
  draw: /\bdraw/i,
  interaction: /destroy|exile|counter target|return target|damage|-\d+\/-\d+|sacrifices?/i,
  tutor: /search your library/i,
  wipe: /destroy|exile|each|all/i,
  protection: /hexproof|shroud|indestructible|protection|phase|ward|can't be/i,
};

/** Quote the Oracle line that actually does the job, not just the first line ("Flying"). */
function lineFor(facts: OracleFacts, role: string | null) {
  const re = role ? ROLE_LINE[role] : undefined;
  return (re && facts.lines.find((line) => re.test(line))) ?? facts.lines[0] ?? "";
}

function manaOnly(facts: OracleFacts) {
  return facts.lines.every((line) => /^(?:\{T\}: )?add /i.test(line) || /^add /i.test(line));
}

/**
 * Immutable Oracle read of the uploaded main deck and sideboard. Nursery is not intent.
 * Every card is read before any edge is drawn. Link is not rewritten by later layers.
 */
export function scaffoldOf(
  read: EngineRead,
  lines: DeckLine[],
  commander?: CachedCard | null,
): { cards: ScaffoldCard[]; intent: string; text: string } {
  const rows = read.rows.filter((r) => r.factors[0] !== "extra copy");
  const factsOf = new Map(rows.map((row) => [row.card.name.toLowerCase(), readOracle(row.card)]));
  const consumedBy = new Map<string, string[]>();
  for (const row of rows) {
    for (const event of row.signals.consumes) {
      const list = consumedBy.get(event) ?? [];
      list.push(row.card.name);
      consumedBy.set(event, list);
    }
  }
  const madeBy = new Map<string, string[]>();
  for (const row of rows) {
    for (const event of new Set([...row.signals.produces, ...row.signals.implicit])) {
      const list = madeBy.get(event) ?? [];
      list.push(row.card.name);
      madeBy.set(event, list);
    }
  }
  // Tribal: the commander names a creature type the list is built around (Krenko counts Goblins).
  const tribe = commanderTribe(read, commander);
  const tribeWord = new RegExp(`\\b${tribe ?? "^$"}s?\\b`, "i");
  const roleCount = new Map<string, number>();
  for (const row of rows) {
    const role = roleOf(row);
    if (role) roleCount.set(role, (roleCount.get(role) ?? 0) + 1);
  }
  const shortName = (commander?.name.toLowerCase().split(/[ ,]/)[0] ?? "").replace(/[^a-z0-9]/g, "");
  const selfGrower =
    !!commander &&
    !!shortName &&
    new RegExp(`\\+1/\\+1 counters? on (?:it|itself|this creature|${shortName})\\b`).test(commander.oracleText.toLowerCase());
  const commanderLegendary = !!commander && /legendary/.test(commander.typeLine.toLowerCase()) && /creature/.test(commander.typeLine.toLowerCase());

  const cards: ScaffoldCard[] = rows.map((row) => {
    const facts = factsOf.get(row.card.name.toLowerCase()) ?? readOracle(row.card);
    const edges: ScaffoldEdge[] = [];
    for (const event of [...row.signals.produces, ...row.signals.implicit]) {
      if (read.commander?.consumes.has(event)) {
        edges.push({ kind: "enables", with: "commander", note: `Oracle makes ${event}, which the commander spends. “${facts.lines[0] ?? ""}”` });
      }
      const users = (consumedBy.get(event) ?? []).filter((name) => name !== row.card.name).slice(0, 2);
      for (const name of users) edges.push({ kind: "enables", with: name, note: `Oracle makes ${event} for ${name}. “${facts.lines[0] ?? ""}”` });
    }
    for (const event of row.signals.consumes) {
      if (read.commander?.produces.has(event)) {
        edges.push({ kind: "enables", with: "commander", note: `Pays off ${event}, which the commander makes. “${facts.lines[0] ?? ""}”` });
        break;
      }
    }
    if (!edges.some((edge) => edge.with === "commander")) {
      for (const event of row.signals.consumes) {
        if (WEAK_PAYOFF.has(event)) continue;
        const makers = (madeBy.get(event) ?? []).filter((name) => name !== row.card.name);
        if (makers.length >= 6) {
          edges.push({
            kind: "enables",
            with: makers[0]!,
            note: `Pays off ${event}, which ${makers.length} cards here make. “${facts.lines[0] ?? ""}”`,
          });
          break;
        }
      }
    }
    if (tribe && (row.signals.tribes.has(tribe) || facts.lines.some((line) => tribeWord.test(line)))) {
      edges.push({ kind: "enables", with: commander?.name ?? "tribe", note: `${tribe[0]!.toUpperCase()}${tribe.slice(1)} deck: the commander counts or rewards ${tribe}s.` });
    }
    if (facts.adds.length || row.signals.produces.has("mana.fast")) {
      edges.push({ kind: "enables", with: "deck", note: `Oracle adds mana. “${lineFor(facts, "ramp")}”` });
    }
    const jobs = ["tutor", "draw", "ramp", "interaction", "protection"] as const;
    if (jobs.some((role) => row.signals.roles.has(role))) {
      const job = jobs.find((role) => row.signals.roles.has(role));
      edges.push({ kind: "enables", with: "deck", note: `Oracle is ${job}. “${lineFor(facts, job ?? null)}”` });
    }
    // Kresh-style commanders that grow themselves win on commander damage: gear that pushes it through is on plan.
    if (
      selfGrower &&
      /equipped creature|enchanted creature/i.test(row.card.oracleText) &&
      /trample|flying|can't be blocked|double strike|lifelink|hexproof|indestructible|shroud/i.test(row.card.oracleText)
    ) {
      edges.push({
        kind: "enables",
        with: commander?.name ?? "commander",
        note: `The commander grows itself and wins on commander damage. This gear pushes it through. “${facts.lines[0] ?? ""}”`,
      });
    }
    if (facts.fear && commanderLegendary) {
      edges.push({
        kind: "enables",
        with: commander?.name ?? "commander",
        note: `Oracle gives a legendary creature fear. “${facts.lines.find((line) => /fear/i.test(line)) ?? facts.lines[0] ?? ""}”`,
      });
    }
    for (const line of lines) {
      if (line.cards.some((c) => c.toLowerCase() === row.card.name.toLowerCase())) {
        edges.push({
          kind: "line",
          with: line.cards.filter((c) => c.toLowerCase() !== row.card.name.toLowerCase()).join(" + ") || "line",
          note: line.produces.join(", ") || "closed line",
        });
      }
    }
    const role = roleOf(row);
    if (role && role !== "land" && (roleCount.get(role) ?? 0) > (ROLE_ROOM[role] ?? 99)) {
      const better = rows
        .filter((other) => other !== row && roleOf(other) === role && other.engineScore > row.engineScore + 15)
        .sort((a, b) => b.engineScore - a.engineScore)[0];
      if (better) {
        const otherFacts = factsOf.get(better.card.name.toLowerCase());
        edges.push({
          kind: "redundant",
          with: better.card.name,
          note: `${roleCount.get(role)} cards already do ${role}, more than a deck needs. This: “${lineFor(facts, role)}”. ${better.card.name} does it better: “${otherFacts ? lineFor(otherFacts, role) : ""}”.`,
        });
      }
    } else if (role === "land") {
      const better = rows.find((other) => {
        if (other === row || !other.land) return false;
        const otherFacts = factsOf.get(other.card.name.toLowerCase());
        if (!otherFacts || !manaOnly(facts) || !manaOnly(otherFacts)) return false;
        const same = facts.adds.length > 0 && facts.adds.every((c) => otherFacts.adds.includes(c));
        return same && facts.entersTapped && !otherFacts.entersTapped;
      });
      if (better) {
        edges.push({
          kind: "redundant",
          with: better.card.name,
          note: `Oracle: this enters tapped and only adds mana. ${better.card.name} adds the same mana and does not enter tapped.`,
        });
      }
    }
    const clash = conflicts(row, read);
    if (clash) edges.push({ kind: "conflicts", with: "commander", note: clash });
    if (!edges.length) edges.push({ kind: "none", with: "", note: "Oracle shares no produce or cost with the other cards in this list" });
    return { name: row.card.name, zone: row.entry.zone, link: row.engineScore, facts, edges };
  });

  if (commander) {
    const facts = readOracle(commander);
    cards.unshift({
      name: commander.name,
      zone: "commander",
      link: 0,
      facts,
      edges: [...(read.commander?.consumes ?? [])].slice(0, 4).map((event) => ({
        kind: "enables" as const,
        with: "deck",
        note: `Commander spends ${event}`,
      })),
    });
  }

  const intent = read.weight || "no repeated trigger";
  const reads = cards.map((card) => {
    const edge = card.edges.find((e) => e.kind !== "none");
    return `- ${card.name} [${card.zone}]: ${oracleLine(card.facts)}${edge ? ` Edge: ${edge.note}` : ""}`;
  });
  const text = [
    "Layer 0, Oracle only. One card at a time. Intake is not in this read.",
    `Intent from those reads: ${intent}.`,
    ...reads,
    "Nursery cards were not read into this layer.",
  ].join("\n");
  return { cards, intent, text };
}

/** A later layer may cut this only if the Oracle read itself left it loose. */
export function cuttableFromScaffold(edges: ScaffoldEdge[]) {
  if (edges.some((edge) => edge.kind === "line")) return false;
  // Working against the deck beats a loose link to one other card.
  if (edges.some((edge) => edge.kind === "conflicts")) return true;
  if (edges.some((edge) => edge.kind === "enables" && edge.with !== "deck")) return false;
  if (edges.some((edge) => edge.kind === "redundant")) return true;
  return edges.every((edge) => edge.kind === "none");
}
export function fitNote(row: Tilted, link: number) {
  const fit = row.score ?? link;
  if (!row.preference || fit === link) return null;
  const dir = fit < link ? "lowered" : "raised";
  return `${row.card.name} link ${link}, fit ${fit} (${dir}: ${row.preference})`;
}
