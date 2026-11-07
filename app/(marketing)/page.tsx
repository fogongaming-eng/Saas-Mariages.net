import Link from 'next/link';
import {
  ArrowRight, BarChart3, CalendarCheck, Check, Clock, Inbox, Mail, MessageSquareText, Repeat, ShieldCheck, Sparkles, Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PricingTable } from '@/components/pricing-table';
import { ContactForm } from '@/components/marketing/contact-form';
import { paidPlansEnabled, siteConfig } from '@/lib/config';

const features = [
  { icon: Inbox, title: 'Capture automatique', body: 'Ajoutez votre adresse Aumatly dans votre compte Mariages.net : chaque nouvelle demande devient une fiche, sans copier-coller ni doublon.' },
  { icon: Sparkles, title: 'Réponses à votre image', body: 'L’IA rédige une réponse personnalisée à partir de vos offres, de vos tarifs et de votre ton. Vous relisez, ajustez, envoyez.' },
  { icon: Repeat, title: 'Relances automatiques', body: 'Sans nouvelles du client après 3 jours ? Aumatly relance pour vous, et s’arrête dès qu’il répond.' },
  { icon: CalendarCheck, title: 'Dates déjà prises signalées', body: 'Bloquez vos dates réservées : une demande sur une date prise est signalée et la réponse le mentionne avec tact.' },
  { icon: MessageSquareText, title: 'Toutes vos conversations', body: 'Demandes, réponses et relances réunies par client, avec le statut : nouveau, rendez-vous, devis, signé.' },
  { icon: BarChart3, title: 'Vos chiffres clés', body: 'Délai de réponse, taux de signature, chiffre d’affaires signé : vous savez ce qui marche, mois après mois.' },
];

const steps = [
  { title: 'Reliez votre compte', body: 'Créez votre espace et ajoutez votre adresse de réception Aumatly dans les réglages de votre compte Mariages.net. Deux minutes.' },
  { title: 'Décrivez votre activité', body: 'Vos prestations, tarifs, zone et dates déjà réservées. C’est la base de chaque réponse : rien n’est inventé.' },
  { title: 'Validez et envoyez', body: 'Chaque demande arrive avec un brouillon prêt. Un clic pour l’envoyer, Aumatly s’occupe des relances.' },
];

const faq = [
  { q: 'Aumatly se connecte-t-il à mon compte Mariages.net ?', a: 'Non. Aumatly reçoit une copie des e-mails de demande que Mariages.net vous envoie, grâce à l’adresse de réception que vous ajoutez dans vos réglages. Nous n’accédons jamais à votre compte ni au site.' },
  { q: 'Les messages partent-ils sans mon accord ?', a: 'Non, par défaut : vous relisez chaque réponse avant l’envoi. Si vous activez l’envoi automatique (première réponse ou relances), un message ne part que si tous les contrôles sont passés : aucun prix inventé, aucune date promise, aucun mécontentement détecté. Sinon, il vous attend.' },
  { q: 'L’IA peut-elle inventer un prix ?', a: 'Elle n’utilise que les offres et tarifs de votre profil. Si une information manque, elle pose la question ou vous signale le point à vérifier avant l’envoi.' },
  { q: 'Combien ça coûte ?', a: paidPlansEnabled ? 'Le forfait Découverte est gratuit sans limite de durée, et les forfaits payants commencent par 14 jours d’essai, résiliables en un clic.' : 'Rien pendant le lancement : toutes les fonctions sont offertes, sans carte bancaire. Des forfaits payants arriveront plus tard ; vous serez prévenu à l’avance et rien ne sera prélevé sans votre accord.' },
  { q: 'Mes données sont-elles protégées ?', a: 'Chaque espace est cloisonné, les mots de passe sont chiffrés et vous pouvez supprimer votre compte et vos données à tout moment.' },
];

function ProductPreview() {
  return (
    <div className="relative">
      <div className="bg-card overflow-hidden rounded-lg border shadow-[0_30px_80px_-30px] shadow-primary/35">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <div className="flex items-center gap-2 text-sm font-medium"><Inbox className="text-primary size-4" /> Demandes</div>
          <Badge variant="secondary"><Sparkles /> 3 brouillons prêts</Badge>
        </div>
        <div className="divide-y">
          {[
            ['Léa & Thomas', '14 juin 2027 · Domaine de Rochevieille', 'Nouveau', 'default'],
            ['Inès & Karim', '6 sept. 2027 · Lyon', 'Relance J+3', 'warning'],
            ['Chloé & Marc', '23 mai 2027 · Annecy', 'Devis envoyé', 'success'],
          ].map(([name, meta, status, variant]) => (
            <div key={name} className="flex items-center gap-3 px-5 py-3.5">
              <span className="bg-secondary text-primary flex size-9 items-center justify-center rounded-full text-xs font-semibold">{name.split(' ')[0][0]}{name.split(' ')[2][0]}</span>
              <div className="min-w-0 flex-1"><p className="text-sm font-medium">{name}</p><p className="text-muted-foreground truncate text-xs">{meta}</p></div>
              <Badge variant={variant as 'default'}>{status}</Badge>
            </div>
          ))}
        </div>
        <div className="bg-muted/60 border-t p-5">
          <p className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-medium"><Sparkles className="text-muted-foreground size-3.5" /> Réponse proposée à Léa & Thomas</p>
          <p className="bg-card rounded-lg border p-4 text-sm leading-relaxed">Bonjour Léa et Thomas, merci pour votre message ! Le 14 juin 2027 est encore libre et le Domaine de Rochevieille est un lieu que je connais bien. Seriez-vous disponibles pour un appel cette semaine ?</p>
          <div className="mt-3 flex gap-2"><span className="bg-primary text-primary-foreground rounded-lg px-3 py-1.5 text-xs font-medium">Envoyer</span><span className="bg-card rounded-lg border px-3 py-1.5 text-xs">Modifier</span></div>
        </div>
      </div>
    </div>
  );
}

// Données structurées (repris d'Open SaaS) : aident les moteurs de recherche à comprendre l'offre et la FAQ.
const structuredData = [
  {
    '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: siteConfig.name,
    applicationCategory: 'BusinessApplication', operatingSystem: 'Web', description: siteConfig.description,
    inLanguage: 'fr', offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
  },
  {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: faq.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
  },
];

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />
      <section>
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24 [&>*]:min-w-0">
          <div>
            <Badge variant="outline" className="bg-card mb-6 max-w-full py-1"><span className="bg-success size-1.5 rounded-full" /> Pour les prestataires présents sur Mariages.net</Badge>
            <h1 className="text-balance text-4xl leading-[1.05] font-semibold break-words sm:text-6xl">
              Répondez à chaque demande de mariage <em className="text-primary font-medium">en deux minutes</em>.
            </h1>
            <p className="text-muted-foreground mt-6 max-w-xl text-lg leading-relaxed">
              {siteConfig.name} reçoit vos demandes Mariages.net, prépare une réponse à votre image et relance les clients au bon moment. Vous signez plus de contrats, sans y passer vos soirées.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg"><Link href="/inscription">Essayer gratuitement <ArrowRight /></Link></Button>
              <Button asChild size="lg" variant="outline"><Link href="#fonctionnement">Voir comment ça marche</Link></Button>
            </div>
            <ul className="text-muted-foreground mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {['Sans carte bancaire', 'Prêt en 5 minutes', 'Vous validez chaque réponse'].map((item) => <li key={item} className="flex items-center gap-1.5"><Check className="text-success size-4" />{item}</li>)}
            </ul>
          </div>
          <ProductPreview />
        </div>
      </section>

      <section className="border-y">
        <div className="text-muted-foreground mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 py-6 text-sm">
          <span className="text-foreground font-medium">Pensé pour</span>
          {['Photographes', 'Vidéastes', 'Lieux de réception', 'Traiteurs', 'DJ', 'Wedding planners', 'Fleuristes'].map((trade) => <span key={trade}>{trade}</span>)}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-24">
        <div className="grid gap-10 md:grid-cols-3">
          {[
            { icon: Clock, title: 'Le premier qui répond marque des points', body: 'Les clients écrivent à plusieurs prestataires le même soir. Une réponse rapide et personnelle fait souvent la différence.' },
            { icon: Mail, title: 'Les demandes s’empilent en saison', body: 'Entre deux mariages, impossible de répondre à tout le monde avec soin. Les meilleures demandes se perdent dans la boîte mail.' },
            { icon: Users, title: 'Une relance oubliée, un contrat perdu', body: 'Beaucoup de clients ne répondent pas au premier message. Sans relance, ils signent ailleurs.' },
          ].map(({ icon: Icon, title, body }) => (
            <div key={title}>
              <Icon className="text-muted-foreground size-6" />
              <h3 className="mt-4 text-xl font-semibold">{title}</h3>
              <p className="text-muted-foreground mt-2 leading-relaxed">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="fonctionnalites" className="bg-card scroll-mt-16 border-y">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <div className="max-w-2xl">
            <p className="text-primary text-sm font-semibold tracking-wide uppercase">Fonctionnalités</p>
            <h2 className="mt-3 text-4xl font-semibold text-balance sm:text-5xl">Tout le suivi commercial, sans le travail répétitif.</h2>
          </div>
          <div className="mt-14 grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title} className="bg-card p-7">
                <span className="bg-secondary text-primary flex size-10 items-center justify-center rounded-lg"><Icon className="size-5" /></span>
                <h3 className="mt-5 font-sans text-base font-semibold tracking-normal">{title}</h3>
                <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="fonctionnement" className="mx-auto max-w-6xl scroll-mt-16 px-5 py-24">
        <div className="max-w-2xl">
          <p className="text-primary text-sm font-semibold tracking-wide uppercase">Comment ça marche</p>
          <h2 className="mt-3 text-4xl font-semibold text-balance sm:text-5xl">Opérationnel avant votre prochain café.</h2>
        </div>
        <ol className="mt-14 grid gap-8 md:grid-cols-3">
          {steps.map((step, index) => (
            <li key={step.title} className="relative">
              <span className="font-display text-muted-foreground text-5xl font-semibold">{String(index + 1).padStart(2, '0')}</span>
              <h3 className="mt-3 text-xl font-semibold">{step.title}</h3>
              <p className="text-muted-foreground mt-2 leading-relaxed">{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="bg-secondary/60 mt-14 flex items-start gap-3 rounded-lg p-5 text-sm">
          <ShieldCheck className="text-primary mt-0.5 size-5 shrink-0" />
          <p><strong>Respectueux de votre compte Mariages.net.</strong> {siteConfig.name} ne se connecte pas à votre espace et n’utilise aucun robot sur le site : il travaille uniquement à partir des e-mails que vous recevez déjà.</p>
        </div>
      </section>

      <section id="tarifs" className="scroll-mt-16 border-y">
        <div className="mx-auto max-w-6xl px-5 py-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-primary text-sm font-semibold tracking-wide uppercase">Tarifs</p>
            <h2 className="mt-3 text-4xl font-semibold text-balance sm:text-5xl">{paidPlansEnabled ? 'Un contrat signé rembourse l’année.' : 'Gratuit pendant le lancement.'}</h2>
            <p className="text-muted-foreground mt-4 text-lg">{paidPlansEnabled ? 'Commencez gratuitement, passez à la vitesse supérieure quand la saison démarre.' : 'Toutes les fonctions sont offertes aux premiers prestataires. Sans carte bancaire.'}</p>
          </div>
          <div className="mt-14"><PricingTable /></div>
        </div>
      </section>

      <section id="faq" className="mx-auto grid max-w-6xl scroll-mt-16 gap-12 px-5 py-24 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <p className="text-primary text-sm font-semibold tracking-wide uppercase">Questions fréquentes</p>
          <h2 className="mt-3 text-4xl font-semibold text-balance">Vous gardez la relation. Nous gardons le fil.</h2>
        </div>
        <div className="divide-y border-y">
          {faq.map((item) => (
            <details key={item.q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                {item.q}<span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="text-muted-foreground mt-3 leading-relaxed">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section id="contact" className="bg-card scroll-mt-16 border-y">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-24 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <p className="text-primary text-sm font-semibold tracking-wide uppercase">Contact</p>
            <h2 className="mt-3 text-4xl font-semibold text-balance">Une question avant de commencer ?</h2>
            <p className="text-muted-foreground mt-4">Écrivez-nous : une vraie personne vous répond, en général dans la journée.</p>
          </div>
          <ContactForm />
        </div>
      </section>

      <section className="px-5 py-24">
        <div className="bg-primary text-primary-foreground relative mx-auto max-w-6xl overflow-hidden rounded-lg px-8 py-16 text-center sm:px-16">
          <h2 className="relative text-4xl font-semibold text-balance sm:text-5xl">La saison arrive. Vos réponses sont prêtes.</h2>
          <p className="relative mx-auto mt-4 max-w-xl opacity-85">Créez votre espace en deux minutes et recevez votre prochaine demande avec un brouillon déjà rédigé.</p>
          <Button asChild size="lg" variant="secondary" className="relative mt-9"><Link href="/inscription">Créer mon espace gratuitement <ArrowRight /></Link></Button>
        </div>
      </section>
    </>
  );
}
