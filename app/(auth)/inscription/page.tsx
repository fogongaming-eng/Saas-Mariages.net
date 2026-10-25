import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '../auth-form';
import DemoButton from '../demo-button';
import { enabledProviders } from '@/lib/auth/providers';

export const metadata: Metadata = { title: 'Créer un compte' };

export const dynamic = 'force-dynamic';

export default function SignUpPage() {
  return <><Suspense><AuthForm mode="inscription" providers={enabledProviders()} /></Suspense><div className="mt-4"><DemoButton /></div></>;
}
