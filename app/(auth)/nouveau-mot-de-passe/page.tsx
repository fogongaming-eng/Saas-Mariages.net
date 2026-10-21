import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetPasswordForm } from '../password-forms';

export const metadata: Metadata = { title: 'Nouveau mot de passe', robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  if (!token || token.length !== 64) {
    return <p className="text-sm">Lien invalide. <Link href="/mot-de-passe-oublie" className="text-primary underline">Faire une nouvelle demande</Link>.</p>;
  }
  return <ResetPasswordForm token={token} />;
}
