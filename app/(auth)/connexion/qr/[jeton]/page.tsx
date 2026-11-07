import type { Metadata } from 'next';
import { QrConnect } from '../qr-connect';

export const metadata: Metadata = { title: 'Connexion à un profil', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Page ouverte en scannant le QR code d'un profil (Paramètres > Profils sur l'appareil principal). */
export default async function QrLoginPage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  return <QrConnect token={jeton} />;
}
