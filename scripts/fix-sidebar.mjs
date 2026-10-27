import { readFileSync, writeFileSync } from 'node:fs';
const p = 'components/app/sidebar.tsx';
let lines = readFileSync(p, 'utf8').split(/\r?\n/);
const start = lines.findIndex((l) => l.includes("/dashboard/documents', label: 'Documents Google'"));
console.log('start', start);
if (start < 0) { console.error('not found'); process.exit(1); }
lines.splice(start, 4, "  { href: '/dashboard/drive', label: 'Espace Documents & Drive', icon: FileText },");
writeFileSync(p, lines.join('\n'), 'utf8');
console.log('done');
