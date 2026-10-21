import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '../auth-form';
import DemoButton from '../demo-button';

export const metadata: Metadata = { title: 'Créer un compte' };

export default function SignUpPage() {
  return <><Suspense><AuthForm mode="inscription" /></Suspense><div className="mt-4"><DemoButton /></div></>;
}
