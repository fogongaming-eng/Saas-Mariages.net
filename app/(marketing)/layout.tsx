import Link from 'next/link';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { siteConfig } from '@/lib/config';

const nav = [
  { href: '/#fonctionnalites', label: 'Fonctionnalités' },
  { href: '/#fonctionnement', label: 'Comment ça marche' },
  { href: '/tarifs', label: 'Tarifs' },
  { href: '/#faq', label: 'FAQ' },
  { href: '/#contact', label: 'Contact' },
];

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-background/80 sticky top-0 z-40 border-b backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Brand />
          <nav className="text-muted-foreground hidden items-center gap-7 text-sm md:flex" aria-label="Navigation principale">
            {nav.map((item) => <Link key={item.href} href={item.href} className="hover:text-foreground transition-colors">{item.label}</Link>)}
          </nav>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><Link href="/connexion">Connexion</Link></Button>
            <Button asChild size="sm"><Link href="/inscription">Commencer gratuitement</Link></Button>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
          <div>
            <Brand />
            <p className="text-muted-foreground mt-3 max-w-xs text-sm">{siteConfig.description}</p>
          </div>
          <div className="text-sm">
            <p className="mb-3 font-medium">Produit</p>
            <ul className="text-muted-foreground space-y-2">
              <li><Link href="/#fonctionnalites" className="hover:text-foreground">Fonctionnalités</Link></li>
              <li><Link href="/tarifs" className="hover:text-foreground">Tarifs</Link></li>
              <li><Link href="/connexion" className="hover:text-foreground">Connexion</Link></li>
              <li><Link href="/#contact" className="hover:text-foreground">Contact</Link></li>
            </ul>
          </div>
          <div className="text-sm">
            <p className="mb-3 font-medium">Légal</p>
            <ul className="text-muted-foreground space-y-2">
              <li><Link href="/mentions-legales" className="hover:text-foreground">Mentions légales</Link></li>
              <li><Link href="/cgv" className="hover:text-foreground">Conditions de vente</Link></li>
              <li><Link href="/confidentialite" className="hover:text-foreground">Confidentialité</Link></li>
            </ul>
          </div>
        </div>
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-col gap-2 border-t px-5 py-6 text-xs sm:flex-row sm:justify-between">
          <span>© {new Date().getFullYear()} {siteConfig.name}. Tous droits réservés.</span>
          <span>{siteConfig.name} est un service indépendant, non affilié à Mariages.net.</span>
        </div>
      </footer>
    </div>
  );
}
