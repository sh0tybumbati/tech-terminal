// Writes public/phones.svg: the outlined-phones texture used in the footer and empty states.  Run: node --experimental-strip-types tools/make-pattern.mjs
import { writeFileSync } from 'node:fs';
import { linePattern } from '../src/iso.ts';
writeFileSync(new URL('../public/phones.svg', import.meta.url), linePattern() + '\n');
console.log('wrote public/phones.svg');
