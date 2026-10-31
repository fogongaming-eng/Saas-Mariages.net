"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavItem {
  label: string;
  href: string;
  badge?: string;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

// Nouvelle structureSidebar réduite à 6 pôles d'action + Réglages en bas
const NAVIGATION: NavGroup[] = [
  {
    group: "OPÉRATIONS",
    items: [
      { label: "Accueil", href: "/dashboard" },
      { label: "Demandes", href: "/dashboard/demandes", badge: "3" },
      { label: "Agenda", href: "/dashboard/agenda" },
      { label: "Boîte mail", href: "/dashboard/emails", badge: "2" },
      { label: "Fichiers Drive", href: "/dashboard/fichiers" },
    ],
  },
  {
    group: "GESTION & ATELIER",
    items: [{ label: "Rapports", href: "/dashboard/rapports" }],
  },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex flex-col h-full w-72 p-8 bg-background border-r border-border">
      {/* Brand */}
      <div className="mb-12 text-3xl font-semibold text-foreground">
        ◎ Aumatly
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-8">
        {NAVIGATION.map((section) => (
          <div key={section.group}>
            {/* Group label */}
            <div className="mb-3 text-sm font-medium uppercase text-muted-foreground">
              {section.group}
            </div>

            {/* Items */}
            <div className="flex flex-col gap-2">
              {section.items.map((item) => {
                const isActive = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`
                      flex items-center justify-between
                      rounded-2xl px-5 py-3 text-base
                      ${isActive ? "bg-muted font-medium text-foreground" : "text-foreground hover:bg-muted"}
                      transition-colors
                    `}
                  >
                    <span>{item.label}</span>
                    {item.badge && (
                      <b className="ml-2 inline-flex min-w-[1.5rem] items-center justify-center rounded-full bg-primary px-3 py-1 text-sm font-medium text-primary-foreground">
                        {item.badge}
                      </b>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  );
}
