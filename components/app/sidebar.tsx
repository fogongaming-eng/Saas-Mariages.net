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
    items: [
      { label: "Rapports", href: "/dashboard/rapports" },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="refonte-side">
      <div className="refonte-brand">◎ Aumatly</div>
      <nav style={{ flex: 1 }}>
        {NAVIGATION.map((section) => (
          <div key={section.group}>
            <div className="refonte-grp">{section.group}</div>
            {section.items.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`refonte-nav ${isActive ? "act" : ""}`}
                >
                  <span>{item.label}</span>
                  {item.badge && <b>{item.badge}</b>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
