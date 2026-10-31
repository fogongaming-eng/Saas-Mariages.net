import { notFound } from 'next/navigation';

// Vitrine des composants « tactiles » pour le développement : introuvable sur le site publié.
export default function ShowcaseLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === 'production') notFound();
  return children;
}
