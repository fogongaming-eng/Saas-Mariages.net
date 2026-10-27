import { permanentRedirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function FilesRedirectPage() {
  permanentRedirect("/dashboard/fichiers");
}
