import type { Metadata } from "next";

import { DriveExplorer } from "@/components/app/drive-explorer";

export const metadata: Metadata = { title: "Fichiers" };
export const dynamic = "force-dynamic";

export default function Page() {
  return <DriveExplorer />;
}