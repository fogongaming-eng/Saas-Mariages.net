import { permanentRedirect } from 'next/navigation';

// Une seule page « Connexions » : celle qui permet aussi de connecter, reconnecter et retirer chaque service.
export default function LegacyConnectionsPage() {
  permanentRedirect('/dashboard/automatisations');
}
