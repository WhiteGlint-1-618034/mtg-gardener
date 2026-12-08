import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Read a file under `data/` on the server, in dev, tests and the deployed build alike.
 *
 * The deployed build (Nitro → Vercel function) does not ship the repo's `data/` folder, and
 * paths built from `import.meta.url` point somewhere else once the code is bundled. That is
 * what broke the live app with "ENOENT … /data/rules/MagicCompRules.txt". So Vite bundles
 * these files as raw text chunks (lazy: each is only loaded when first read). Plain Node
 * (tests, scripts) has no `import.meta.glob` and reads from disk instead.
 */
type Loader = () => Promise<string>;

let bundled: Record<string, Loader> = {};
try {
  bundled = import.meta.glob(
    [
      "/data/rules/MagicCompRules.txt",
      "/data/catalog/built/cards.sig.jsonl",
      "/data/catalog/built/rulings.jsonl",
      "/data/catalog/built/lines.jsonl",
      "/data/catalog/built/tags.jsonl",
    ],
    { query: "?raw", import: "default" },
  ) as Record<string, Loader>;
} catch {
  // Not running under Vite.
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

/** `rel` is relative to `data/`, e.g. "rules/MagicCompRules.txt". Returns null if missing. */
export async function readDataFile(rel: string): Promise<string | null> {
  const load = bundled[`/data/${rel}`];
  if (load) return load();
  try {
    return await readFile(join(repoRoot, "data", rel), "utf8");
  } catch {
    return null;
  }
}
