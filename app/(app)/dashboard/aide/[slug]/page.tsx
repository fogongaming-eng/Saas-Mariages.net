import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { HELP_ARTICLES, articleBySlug, topicTitle } from '@/lib/support/articles';
import { requireTeam } from '@/lib/team';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = articleBySlug((await params).slug);
  return { title: article ? article.title : 'Aide' };
}

/** Un article du centre d'aide : les étapes, l'explication, et le lien vers l'endroit où agir. */
export default async function HelpArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  await requireTeam();
  const article = articleBySlug((await params).slug);
  if (!article) notFound();
  const related = HELP_ARTICLES.filter((entry) => entry.topic === article.topic && entry.slug !== article.slug).slice(0, 3);
  return (
    <article className="mx-auto max-w-2xl">
      <Link href="/dashboard/aide" className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1.5 text-sm"><ArrowLeft className="size-4" aria-hidden /> Aide · {topicTitle(article.topic)}</Link>
      <PageHeader title={article.title} description={article.summary} />
      {article.steps && (
        <ol className="mb-6 space-y-2">
          {article.steps.map((step, index) => (
            <li key={step} className="flex gap-3 text-sm">
              <span className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{index + 1}</span>
              <span className="pt-0.5">{step}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="space-y-4 text-sm leading-relaxed">{article.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
      {article.action && <Button asChild className="mt-6"><Link href={article.action.href}>{article.action.label} <ArrowRight /></Link></Button>}
      {related.length > 0 && (
        <section aria-label="Dans le même sujet" className="mt-10 space-y-2 border-t pt-6">
          <h2 className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">Dans le même sujet</h2>
          <ul className="space-y-1">
            {related.map((entry) => <li key={entry.slug}><Link href={`/dashboard/aide/${entry.slug}`} className="text-sm underline-offset-4 hover:underline">{entry.title}</Link></li>)}
          </ul>
        </section>
      )}
    </article>
  );
}
