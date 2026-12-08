"use server";

import { revalidatePath } from "next/cache";
import { requireTeam } from "@/lib/team";
import { importLeadsFile, TAILLE_MAX_IMPORT } from "@/lib/leads/import-file";

// Logique d'import partagée avec la nouvelle interface (lib/leads/import-file.ts).
export async function importCouples(formData: FormData) {
  const { team, user } = await requireTeam();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { imported: 0, error: "Aucun fichier sélectionné." };
  }
  if (file.size > TAILLE_MAX_IMPORT) return { imported: 0, error: "Fichier trop volumineux (5 Mo maximum)." };
  const resultat = await importLeadsFile(team, user.id, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) });
  if (!resultat.error) revalidatePath("/dashboard/clients");
  return resultat;
}
