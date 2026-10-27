'use client';

import Link from 'next/link';
import { Folder, FileText } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export type DocumentLibraryItem = { id: string; name: string; mimeType?: string; url: string };

export function DocumentLibrary({ items }: { items: DocumentLibraryItem[] }) {
  return (
    <Card>
      <CardHeader><CardTitle>Bibliothèque de documents</CardTitle></CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-muted-foreground text-sm">Aucun document dans la bibliothèque pour le moment.</p>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 rounded-lg border px-3 py-2">
                {item.mimeType?.includes('folder') ? <Folder className="size-4" /> : <FileText className="size-4" />}
                <Link href={item.url} target="_blank" rel="noreferrer" className="flex-1 truncate text-sm hover:underline">{item.name}</Link>
                <Button asChild size="sm" variant="outline"><a href={item.url} target="_blank" rel="noreferrer">Ouvrir</a></Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export { DocumentLibrary as DriveLibrary };
export { DocumentLibrary as GoogleDriveLibrary };
