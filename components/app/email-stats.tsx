'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  TactileDialog, TactileDialogContent, TactileDialogDescription, TactileDialogHeader, TactileDialogTitle,
} from '@/components/ui/tactile-dialog';
import { EmailActivity } from '@/components/app/email-activity';
import type { MailActivity } from '@/lib/mailbox/activity';
import type { HeatCell } from '@/lib/mailbox/heatmap';
import { cn } from '@/lib/utils';

export type CategoryStat = { key: string; label: string; gmailLabel: string; count: number; href: string };
export type DecisionStat = { key: 'regle' | 'ia' | 'verifier'; label: string; count: number; href: string | null };
export type DayStat = { day: string; label: string; longLabel: string; value: number; byCategory: { label: string; count: number }[]; href: string };

// Ce que veut dire chaque chiffre, en clair : affiché au clic sur la statistique.
const CATEGORY_HELP: Record<string, string> = {
  demande: 'Les demandes de mariage reçues : Mariages.net, formulaires de votre site, e-mails directs. Chacune devient une fiche dans Demandes, avec une réponse préparée.',
  couple: 'Les échanges avec des clients déjà en contact : leurs réponses, leurs questions, leurs documents.',
  administratif: 'Factures, banque, impôts, assurances, fournisseurs : rangés à part pour ne pas encombrer votre journée.',
  publicite: 'Lettres d’information, promotions et notifications automatiques : écartées du travail du jour.',
  autre: 'Ce qui n’entre dans aucune catégorie. Un e-mail mal rangé se reclasse en un clic depuis sa fiche.',
};
const DECISION_HELP: Record<DecisionStat['key'], string> = {
  regle: 'Rangés par des règles sûres (expéditeur Mariages.net, adresses et domaines connus) : instantané, sans IA.',
  ia: 'Rangés par l’IA quand aucune règle ne suffisait. Chaque décision est tracée et peut être corrigée.',
  verifier: 'Rangés par défaut, ou dont le libellé n’a pas encore été posé dans Gmail : un coup d’œil suffit, et un clic les reclasse.',
};

type Detail =
  | { kind: 'category'; stat: CategoryStat }
  | { kind: 'decision'; stat: DecisionStat }
  | { kind: 'day'; stat: DayStat };

/** Barres qui se remplissent à l'affichage (sauf si l'animation est désactivée dans le système). */
function useGrown() {
  const [grown, setGrown] = useState(false);
  useEffect(() => { const frame = requestAnimationFrame(() => setGrown(true)); return () => cancelAnimationFrame(frame); }, []);
  return grown;
}

const percent = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

/** Statistiques de la boîte : animées au survol, et chaque chiffre s'explique au clic. */
export function EmailStats({ total, categories, decisions, activity }: { total: number; categories: CategoryStat[]; decisions: DecisionStat[]; activity: MailActivity }) {
  const grown = useGrown();
  const [detail, setDetail] = useState<Detail | null>(null);
  const labels = Object.fromEntries(categories.map((stat) => [stat.key, stat.label]));
  // Une case du calendrier ouvre le même détail qu'un jour : répartition par catégorie, puis les e-mails du jour.
  const openDay = (cell: HeatCell) => setDetail({
    kind: 'day',
    stat: {
      day: cell.day,
      label: cell.day,
      longLabel: new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${cell.day}T00:00:00Z`)),
      value: cell.total,
      byCategory: categories.map((stat) => ({ label: stat.label, count: cell.byCategory[stat.key] ?? 0 })),
      href: `/dashboard/emails?jour=${cell.day}`,
    },
  });

  return (
    <>
      <section aria-labelledby="mail-summary-title" className="mb-8">
        <h2 id="mail-summary-title" className="mb-3 text-sm font-medium">Répartition de votre boîte · {total} e-mails</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {categories.map((stat) => (
            <button
              key={stat.key}
              type="button"
              onClick={() => setDetail({ kind: 'category', stat })}
              aria-label={`${stat.label} : ${stat.count} e-mails. Voir le détail`}
              className="group rounded-lg border bg-card p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:bg-muted/40 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-medium">{stat.label}</span>
                <span className="text-sm font-semibold tabular-nums">{stat.count}</span>
              </div>
              <div className="bg-muted mt-3 h-2 overflow-hidden rounded-full" aria-hidden>
                <div
                  className="bg-primary h-full rounded-full transition-[width,filter] duration-700 ease-out group-hover:brightness-125 motion-reduce:transition-none"
                  style={{ width: grown ? `${percent(stat.count, total)}%` : '0%' }}
                />
              </div>
              <p className="text-muted-foreground mt-2 flex items-center justify-between gap-2 text-xs">
                <span className="truncate">{percent(stat.count, total)} % de la boîte</span>
                <Info className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
              </p>
            </button>
          ))}
        </div>
      </section>

      <section aria-label="Comment vos e-mails ont été triés" className="mb-8 grid gap-3 sm:grid-cols-3">
        {decisions.map((stat) => (
          <button
            key={stat.key}
            type="button"
            onClick={() => setDetail({ kind: 'decision', stat })}
            aria-label={`${stat.label} : ${stat.count} sur ${total}. Voir le détail`}
            className="group rounded-lg border bg-card px-4 py-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
          >
            <p className="text-muted-foreground flex items-center justify-between text-xs">{stat.label}<Info className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden /></p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{stat.count}<span className="text-muted-foreground ml-1 text-xs font-normal">/ {total}</span></p>
            <div className="bg-muted mt-2 h-1.5 overflow-hidden rounded-full" aria-hidden>
              <div className={cn('h-full rounded-full transition-[width,filter] duration-700 ease-out group-hover:brightness-125 motion-reduce:transition-none', stat.key === 'verifier' ? 'bg-warning' : 'bg-primary')} style={{ width: grown ? `${percent(stat.count, total)}%` : '0%' }} />
            </div>
          </button>
        ))}
      </section>

      <EmailActivity activity={activity} categoryLabels={labels} onDay={openDay} />

      <TactileDialog open={detail !== null} onOpenChange={(open) => { if (!open) setDetail(null); }}>
        <TactileDialogContent className="bg-card w-[calc(100vw-2rem)] max-w-md space-y-4 rounded-2xl p-5 sm:p-6">
          {detail?.kind === 'category' && (
            <>
              <TactileDialogHeader>
                <TactileDialogTitle>{detail.stat.label}</TactileDialogTitle>
                <TactileDialogDescription>{detail.stat.count} e-mail{detail.stat.count === 1 ? '' : 's'}, soit {percent(detail.stat.count, total)} % de votre boîte.</TactileDialogDescription>
              </TactileDialogHeader>
              <p className="text-sm leading-relaxed">{CATEGORY_HELP[detail.stat.key] ?? ''}</p>
              <p className="text-muted-foreground text-xs">Dans Gmail, ces e-mails portent le libellé « {detail.stat.gmailLabel} ».</p>
              <Button asChild className="w-full sm:w-auto"><Link href={detail.stat.href} onClick={() => setDetail(null)}>Voir ces e-mails <ArrowRight /></Link></Button>
            </>
          )}
          {detail?.kind === 'decision' && (
            <>
              <TactileDialogHeader>
                <TactileDialogTitle>{detail.stat.label}</TactileDialogTitle>
                <TactileDialogDescription>{detail.stat.count} e-mail{detail.stat.count === 1 ? '' : 's'} sur {total}.</TactileDialogDescription>
              </TactileDialogHeader>
              <p className="text-sm leading-relaxed">{DECISION_HELP[detail.stat.key]}</p>
              {detail.stat.href && detail.stat.count > 0 && (
                <Button asChild className="w-full sm:w-auto"><Link href={detail.stat.href} onClick={() => setDetail(null)}>Voir ces e-mails <ArrowRight /></Link></Button>
              )}
            </>
          )}
          {detail?.kind === 'day' && (
            <>
              <TactileDialogHeader>
                <TactileDialogTitle className="first-letter:uppercase">{detail.stat.longLabel}</TactileDialogTitle>
                <TactileDialogDescription>{detail.stat.value} e-mail{detail.stat.value === 1 ? '' : 's'} reçu{detail.stat.value === 1 ? '' : 's'} ce jour-là.</TactileDialogDescription>
              </TactileDialogHeader>
              {detail.stat.byCategory.some((item) => item.count > 0) ? (
                <ul className="space-y-2" aria-label="Par catégorie">
                  {detail.stat.byCategory.filter((item) => item.count > 0).map((item) => (
                    <li key={item.label} className="flex items-center gap-3 text-sm">
                      <span className="w-28 shrink-0 truncate">{item.label}</span>
                      <span className="bg-muted h-2 flex-1 overflow-hidden rounded-full"><span className="bg-primary block h-full rounded-full" style={{ width: `${percent(item.count, detail.stat.value)}%` }} /></span>
                      <span className="w-6 text-right tabular-nums">{item.count}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-muted-foreground text-sm">Aucun e-mail ce jour-là.</p>}
              {detail.stat.value > 0 && <Button asChild className="w-full sm:w-auto"><Link href={detail.stat.href} onClick={() => setDetail(null)}>Voir les e-mails de ce jour <ArrowRight /></Link></Button>}
            </>
          )}
        </TactileDialogContent>
      </TactileDialog>
    </>
  );
}
