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
    <nav
      className="flex flex-wrap gap-4 border-b border-border pb-6"
      aria-label="Hub Google"
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active =
          pathname === tab.href || pathname.startsWith(`${tab.href}/`);

        return (
          <Link
            key={tab.label}
            href={tab.href}
            className={cn(
              'inline-flex items-center gap-3 rounded-2xl px-5 py-4 text-base font-medium transition-colors',
              active
                ? 'bg-card text-foreground shadow-sm ring-2 ring-ring'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon className="size-5" />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export { GoogleHub as DriveHub };
export default GoogleHub;
