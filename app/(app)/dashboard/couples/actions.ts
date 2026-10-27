"use server";

import { revalidatePath } from "next/cache";
import * as XLSX from "xlsx";

import { requireTeam } from "@/lib/team";
import { createLead } from "@/lib/leads/service";
import { parseLeadsCsv } from "@/lib/leads/csv";

export async function importCouples(formData: FormData) {
  const { team } = await requireTeam();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { imported: 0, error: "Aucun fichier sélectionné." };
  }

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

  let imported = 0;
  for (const lead of parsed) {
    const created = await createLead(team, lead, { source: "import" });
    if (created) imported += 1;
  }

  revalidatePath("/dashboard/couples");
  return { imported };
}