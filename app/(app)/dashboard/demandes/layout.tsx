import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Demandes — Aumatly',
};

export default function DemandesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}