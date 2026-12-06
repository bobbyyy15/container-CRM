// Post-processes the generated database types (npm run db:types).
//
// `supabase gen types` marks a function argument that has a DEFAULT as optional
// (`p_city?: string`) but not nullable. Postgres accepts NULL for any argument, and the
// backend passes `?? null` for blank fields all the time, so without this step every such
// call fails to typecheck. This adds `| null` to every argument of every function in the
// public schema. Each function decides what NULL means (most refuse a missing required
// value with their own message); the types still check each argument's name and presence.
//
// Usage: node scripts/nullable-function-args.mjs src/types/database.types.ts
import { readFileSync, writeFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('Pass the path of the generated types file.');
const source = readFileSync(file, 'utf8');

const start = source.indexOf('\n    Functions: {');
const end = source.indexOf('\n    Enums: {', start);
if (start < 0 || end < 0) throw new Error('Could not find the Functions section in ' + file);

const addNull = (type) => (/\bnull\b/.test(type) ? type : `${type.trimEnd()} | null`);

// Only arguments of a plain type (string, number, boolean, Json, arrays and unions of
// those) are rewritten. Anything else, such as a whole-row argument spelled across several
// lines, is left exactly as generated.
const PLAIN = String.raw`(?:string|number|boolean|Json|unknown)(?:\[\])?`;
const SIMPLE_ARG = new RegExp(String.raw`(\b\w+)(\??):\s*(${PLAIN}(?:\s*\|\s*(?:${PLAIN}|null|undefined))*)(?=\s*[;\n}])`, 'g');

// Rewrite each `Args: { ... }` object (including each member of an overload union).
const functions = source.slice(start, end).replace(/Args:\s*(\{[\s\S]*?\}(?:\s*\|\s*\{[\s\S]*?\})*)/g, (match, objects) =>
  match.replace(objects, objects.replace(SIMPLE_ARG, (_, name, optional, type) => `${name}${optional}: ${addNull(type)}`)),
);

const result = source.slice(0, start) + functions + source.slice(end);
writeFileSync(file, result);
console.log(result === source ? 'Function arguments already nullable.' : 'Made function arguments nullable.');
