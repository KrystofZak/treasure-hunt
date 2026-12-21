// Writes public/hunt.json from a draft file (a backup downloaded from the editor),
// or from the example hunt in src/editor/demo.ts when no file is given.
// Run: npm run hunt (reads hunt-draft.json) or npm run demo-hunt
import { readFileSync, writeFileSync } from 'node:fs';
import { demoDraft } from '../src/editor/demo.ts';
import { isDraft } from '../src/editor/draft.ts';
import { publishHunt } from '../src/lib/hunt.ts';

const draftPath = process.argv[2];
let draft = demoDraft();
if (draftPath) {
  const parsed: unknown = JSON.parse(readFileSync(draftPath, 'utf8'));
  if (!isDraft(parsed)) throw new Error(`${draftPath} is not a hunt draft. Make one with Download backup in the editor.`);
  draft = parsed;
}

const hunt = await publishHunt(draft);
const target = new URL('../public/hunt.json', import.meta.url);
writeFileSync(target, `${JSON.stringify(hunt, null, 2)}\n`);
console.log(`Wrote ${target.pathname} (start and ${hunt.count} places, id ${hunt.id})`);
