"use server";

import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";

import { requireTeam } from "@/lib/team";
import { createLead } from "@/lib/leads/service";
import { parseLeadsCsv } from "@/lib/leads/csv";

export async function importCouples(formData: FormData) {
  const { team, user } = await requireTeam();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { imported: 0, error: "Aucun fichier sélectionné." };
  }
  if (file.size > 5_000_000) return { imported: 0, error: "Fichier trop volumineux (5 Mo maximum)." };

  const buffer = Buffer.from(await file.arrayBuffer());
  let parsed: ReturnType<typeof parseLeadsCsv> = [];

  if (file.name.toLowerCase().endsWith(".csv")) {
    parsed = parseLeadsCsv(buffer.toString("utf8"));
  } else {
    const workbook = XLSX.read(buffer, { type: "buffer" });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) return { imported: 0, error: "Feuille Excel introuvable." };
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: "",
      raw: false,
    });
    const csv = rows
      .map((row) =>
        (Array.isArray(row) ? row : []).map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","),
      )
      .join("\n");
    parsed = parseLeadsCsv(csv);
  }

  if (parsed.length === 0) return { imported: 0, error: "Aucun couple reconnu : la première ligne doit contenir les noms de colonnes (Nom, E-mail, Date…)." };
  let imported = 0;
  // Même clé que l'import CSV des demandes : réimporter le même fichier ne crée pas de doublon.
  for (const lead of parsed.slice(0, 1000)) {
    const externalId = lead.email ? `csv:${lead.email}:${lead.weddingDate ?? ""}` : null;
    const created = await createLead(team, lead, { source: "import", externalId, userId: user.id });
    if (created) imported += 1;
  }

  revalidatePath("/dashboard/couples");
  return { imported };
}