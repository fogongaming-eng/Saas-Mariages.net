import { Check, ShieldCheck } from 'lucide-react';
import { Brand } from '@/components/brand';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Brand />
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-12">{children}</div>
      </div>
      <aside className="bg-primary text-primary-foreground relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-14">
        <div className="bg-gold/25 absolute -right-24 -top-24 size-96 rounded-full blur-3xl" />
        <div className="bg-primary-foreground/10 absolute -bottom-32 -left-20 size-96 rounded-full blur-3xl" />
        <div className="relative">
          <p className="text-gold text-sm font-semibold tracking-wide uppercase">Pour les pros du mariage</p>
          <h2 className="mt-4 max-w-md text-4xl leading-tight font-semibold">Chaque demande mérite une réponse rapide et personnelle.</h2>
          <ul className="mt-10 space-y-4 text-[15px] opacity-90">
            {['Vos demandes Mariages.net capturées automatiquement', 'Une réponse rédigée à votre image en quelques secondes', 'Des relances qui partent au bon moment'].map((item) => (
              <li key={item} className="flex gap-3"><Check className="text-gold mt-0.5 size-5 shrink-0" />{item}</li>
            ))}
          </ul>
        </div>
        <div className="bg-primary-foreground/8 relative flex gap-4 rounded-2xl border border-white/10 p-6">
          <ShieldCheck className="text-gold size-6 shrink-0" />
          <p className="text-[15px] leading-relaxed opacity-90">Vous relisez chaque réponse avant l’envoi. Aucun accès à votre compte Mariages.net n’est demandé : tout passe par les e-mails que vous recevez déjà.</p>
        </div>
      </aside>
    </div>
  );
}
