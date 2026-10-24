import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, Phone, PhoneIncoming, Search, UserPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { STATUS_META } from '@/components/app/lead-status';
import { findLeadsByPhone, toMatch } from '@/lib/calls/lookup';
import { formatWeddingDate } from '@/lib/leads/render';
import { formatPhone } from '@/lib/phone';
import { requireTeam } from '@/lib/team';

export const metadata: Metadata = { title: 'Qui appelle ?', robots: { index: false } };
export const dynamic = 'force-dynamic';

// Fiche d'appel : ouverte par l'application mobile quand on touche l'appel, par le lien du contact
// Google, ou en tapant le numéro qui sonne. Le couple en un coup d'œil, et toute l'offre en un clic.
export default async function CallPage({ searchParams }: { searchParams: Promise<{ numero?: string }> }) {
  const { team } = await requireTeam();
  const { numero } = await searchParams;
  const { number, leads } = numero ? await findLeadsByPhone(team.id, numero) : { number: null, leads: [] };
  const lead = leads[0];
  const match = lead ? toMatch(lead) : null;

  return (
    <div className="mx-auto max-w-xl">
      <form className="mb-8 flex gap-2" action="/dashboard/appel">
        <label htmlFor="numero" className="sr-only">Numéro qui appelle</label>
        <Input id="numero" name="numero" type="tel" inputMode="tel" autoComplete="off" defaultValue={numero ?? ''} placeholder="Numéro qui appelle, ex. 06 12 34 56 78" className="h-11" autoFocus={!numero} />
        <Button type="submit" size="lg" className="shrink-0"><Search /> Chercher</Button>
      </form>

      {numero && !number && <p className="bg-secondary rounded-xl px-4 py-3 text-sm">Ce numéro n’est pas reconnu. Vérifiez qu’il est complet (10 chiffres, ou au format +33…).</p>}

      {number && (
        <Card className="gap-0 overflow-hidden py-0">
          {/* Ce que le pro voit sur l'écran d'appel : le numéro, et en gris dessous le couple. */}
          <div className="bg-secondary/60 flex flex-col items-center px-6 pt-8 pb-6 text-center">
            <span className="bg-primary/10 text-primary mb-4 inline-flex size-14 items-center justify-center rounded-full"><PhoneIncoming className="size-6" /></span>
            <p className="text-2xl font-semibold tracking-wide tabular-nums">{formatPhone(number)}</p>
            {match ? (
              <>
                <p className="text-muted-foreground mt-1 text-base">{match.name}</p>
                <p className="text-muted-foreground text-sm">{match.label}</p>
              </>
            ) : <p className="text-muted-foreground mt-1">Numéro inconnu dans vos demandes</p>}
          </div>

          <CardContent className="space-y-5 py-6">
            {lead && match ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <h1 className="text-xl font-semibold">{lead.coupleName}</h1>
                  <Badge variant={STATUS_META[lead.status].variant}>{STATUS_META[lead.status].label}</Badge>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div><dt className="text-muted-foreground">Date</dt><dd className="font-medium">{formatWeddingDate(lead.weddingDate) || 'À préciser'}</dd></div>
                  <div><dt className="text-muted-foreground">Lieu</dt><dd className="font-medium">{lead.location || 'À préciser'}</dd></div>
                  <div><dt className="text-muted-foreground">Invités</dt><dd className="font-medium">{lead.guests ?? '—'}</dd></div>
                  <div><dt className="text-muted-foreground">Budget</dt><dd className="font-medium">{lead.budget ? `${lead.budget.toLocaleString('fr-FR')} €` : '—'}</dd></div>
                </dl>
                {lead.dateConflict && <p className="bg-destructive/8 text-destructive rounded-lg px-3 py-2 text-sm">Attention : cette date est déjà bloquée dans votre agenda.</p>}
                {lead.message && <blockquote className="text-muted-foreground border-l-2 pl-3 text-sm italic">« {lead.message.slice(0, 280)}{lead.message.length > 280 ? '…' : ''} »</blockquote>}
                {lead.notes && <p className="bg-secondary rounded-lg px-3 py-2 text-sm"><span className="font-medium">Vos notes : </span>{lead.notes}</p>}
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button asChild size="lg" className="flex-1"><Link href={`/dashboard/demandes/${lead.id}`}>Voir toute l’offre <ArrowRight /></Link></Button>
                  <Button asChild size="lg" variant="outline"><a href={`tel:${number}`}><Phone /> Rappeler</a></Button>
                </div>
                {leads.length > 1 && (
                  <div className="border-t pt-4">
                    <p className="text-muted-foreground mb-2 text-xs">Autres demandes avec ce numéro</p>
                    <ul className="space-y-1 text-sm">
                      {leads.slice(1).map((other) => (
                        <li key={other.id}><Link href={`/dashboard/demandes/${other.id}`} className="text-primary hover:underline">{other.coupleName} — {formatWeddingDate(other.weddingDate) || 'date à préciser'}</Link></li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3 text-center">
                <p className="text-muted-foreground text-sm">Personne ne correspond à ce numéro. Un nouveau couple ? Créez sa demande pendant l’appel.</p>
                <Button asChild size="lg"><Link href={`/dashboard/demandes/nouvelle?telephone=${encodeURIComponent(number)}`}><UserPlus /> Créer une demande</Link></Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {!numero && (
        <p className="text-muted-foreground text-center text-sm">Avec l’application Android reliée (Connexions → Appels entrants), le nom du couple s’affiche en gris sous le numéro dès qu’il appelle. Ici, retrouvez sa demande à partir de n’importe quel numéro.</p>
      )}
    </div>
  );
}
