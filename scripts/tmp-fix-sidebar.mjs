import { readFileSync, writeFileSync } from 'node:fs';
const p = 'components/app/sidebar.tsx';
let s = readFileSync(p, 'utf8');
const old = "  { href: '/dashboard/documents', label: 'Documents Google', icon: FileText },\n  { href: '/dashboard/bibliotheque', label: 'Bibliothèque Drive', icon: FileText },\n  { href: '/dashboard/drive', label: 'Google Drive', icon: FileText },\n  { href: '/dashboard/tableur', label: 'Tableur Google', icon: Table2 },";
const neu = "  { href: '/dashboard/drive', label: 'Espace Documents & Drive', icon: FileText },";
if (!s.includes(old)) { console.error('OLD NOT FOUND'); process.exit(1); }
s = s.replace(old, neu);
writeFileSync(p, s, 'utf8');
console.log('done');
"