// Lets `node --experimental-strip-types --test` run the app's TypeScript tests.
// The source uses bundler-style imports ("./parse", "@/lib/x") that plain Node can't
// resolve, so this hook tries the usual suffixes before giving up.
import { register } from "node:module";

register("./ts-resolve-hooks.mjs", import.meta.url);
