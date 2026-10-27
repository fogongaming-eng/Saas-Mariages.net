import type { Metadata } from "next";

import { FilesPage } from "@/components/app/files-page";

export const metadata: Metadata = { title: "Fichiers" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <FilesPage />;
}
