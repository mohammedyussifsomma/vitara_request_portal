// Fails the production build if any staff email, staff name or sample backlog
// title from the seed data ends up in the public bundle.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const outDir = process.argv[2] ?? 'out-prod';
const seedSource = ['src/domain/seedData.ts', 'src/domain/seedIssuesData.ts']
  .map((p) => readFileSync(p, 'utf8'))
  .join('\n');

const GENERIC_NAMES = new Set([
  'Product Lead',
  'Product Team',
  'Super Admin',
  'Vitara User',
]);
const PLACEHOLDER_EMAILS = new Set([
  'name@vitara.ag',
  'nom@vitara.ag',
  'colleague@vitara.ag',
  'sample.requester@vitara.ag',
  'tester@vitara.ag',
]);

const unescape = (s) => s.replace(/\\(['"\\])/g, '$1');
const collect = (regex) =>
  [...seedSource.matchAll(regex)].map((m) => unescape(m[1]));

const names = collect(
  /(?:_NAME|\w+Name|\w+By)\s*[:=]\s*'([A-ZÀ-Ý][\p{L}.'-]+(?: [A-ZÀ-Ý][\p{L}.'-]+)+)'/gu
).filter((n) => !GENERIC_NAMES.has(n));
const requestTitles = collect(
  /displayId: '[^']+',\s*title:\s*'((?:[^'\\]|\\.)+)'/g
);
const forbiddenEnvLabels = [
  'Production Workspace',
  'Espace Production',
  'Live Production',
  'vitara2026',
];
const forbidden = new Set([...names, ...requestTitles, ...forbiddenEnvLabels]);

if (names.length < 5 || requestTitles.length < 5) {
  console.error('Bundle check could not read the seed data; update its patterns.');
  process.exit(1);
}

const files = readdirSync(outDir, { recursive: true })
  .map(String)
  .filter((f) => /\.(js|html|txt|json|css|map)$/.test(f));

const leaks = [];
for (const file of files) {
  const text = readFileSync(join(outDir, file), 'utf8');
  for (const value of forbidden) {
    if (text.includes(value)) leaks.push(`${file}: ${value}`);
  }
  for (const [email] of text.matchAll(
    /[\w.+-]+@(?:vitara\.ag|sommalife\.com|vitaragroup\.com)/gi
  )) {
    if (!PLACEHOLDER_EMAILS.has(email.toLowerCase())) {
      leaks.push(`${file}: ${email}`);
    }
  }
}

if (leaks.length > 0) {
  console.error(`Sample or staff data found in ${outDir}:`);
  for (const leak of new Set(leaks)) console.error(`  ${leak}`);
  process.exit(1);
}
console.log(
  `Bundle check passed: ${files.length} files, ${forbidden.size} names and titles.`
);
