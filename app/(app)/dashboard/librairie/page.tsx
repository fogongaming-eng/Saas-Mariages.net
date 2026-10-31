import { permanentRedirect } from 'next/navigation';

// Ancienne adresse de la bibliothèque : tout est désormais dans « Fichiers Drive ».
export default function LegacyLibraryPage() {
  permanentRedirect('/dashboard/fichiers');
}
