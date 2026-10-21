import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '../auth-form';
import DemoButton from '../demo-button';

export const metadata: Metadata = { title: 'Connexion' };

export default function SignInPage() {
  return <><Suspense><AuthForm mode="connexion" /></Suspense><div className="mt-4"><DemoButton /></div></>;
}
