import { readFileSync, writeFileSync } from 'node:fs';
const p = 'lib/google/connection.ts';
let s = readFileSync(p, 'utf8');
s = s.replace(/'calendar' \| 'sheets' \| 'docs'/g, "'calendar' | 'sheets' | 'docs' | 'drive'");
writeFileSync(p, s, 'utf8');
console.log('done');