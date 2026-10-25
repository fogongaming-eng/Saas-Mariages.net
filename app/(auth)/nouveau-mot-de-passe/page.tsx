import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetPasswordForm } from '../password-forms';

export const metadata: Metadata = { title: 'Nouveau mot de passe', robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  if (!token || error || !/^[\w-]{16,128}$/.test(token)) {
    return <p className="text-sm">Ce lien a expiré ou n’est pas valide. <Link href="/mot-de-passe-oublie" className="text-primary underline">Faire une nouvelle demande</Link>.</p>;
  }
  return <ResetPasswordForm token={token} />;
}
