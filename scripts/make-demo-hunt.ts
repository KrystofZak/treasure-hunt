// Writes public/hunt.json from the example hunt in src/editor/demo.ts.
// Run: npm run demo-hunt
import { writeFileSync } from 'node:fs';
import { demoDraft } from '../src/editor/demo.ts';
import { publishHunt } from '../src/lib/hunt.ts';

const hunt = await publishHunt(demoDraft());
const target = new URL('../public/hunt.json', import.meta.url);
writeFileSync(target, `${JSON.stringify(hunt, null, 2)}\n`);
console.log(`Wrote ${target.pathname} (${hunt.count} places, id ${hunt.id})`);
