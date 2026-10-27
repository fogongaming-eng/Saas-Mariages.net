'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { Folder, FileText, Table2, Sparkles } from 'lucide-react';

const tabs = [
  { href: '/dashboard/drive', label: 'Bibliothèque / Fichiers', icon: Folder },
  { href: '/dashboard/documents', label: 'Éditeur de documents', icon: FileText },
  { href: '/dashboard/tableur', label: 'Tableurs de gestion', icon: Table2 },
  { href: '/dashboard/documents', label: 'Brouillons & Rédaction IA', icon: Sparkles },
];

export function GoogleHub() {
  const pathname = usePathname();
  return (
    <nav className="flex flex-wrap gap-2 border-b pb-3" aria-label="Hub Google">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.label}
            href={tab.href}
            className={cn(
              'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors',
              active ? 'bg-card text-foreground font-medium shadow-xs ring-1 ring-border' : 'text-muted-foreground hover:bg-card/60 hover:text-foreground',
            )}
          >
            <Icon className="size-4" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export { GoogleHub as DriveHub };
export default GoogleHub;