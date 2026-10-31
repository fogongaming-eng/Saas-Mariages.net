'use client';

import Link from 'next/link';
import { Folder, FileText } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export type DocumentLibraryItem = { id: string; name: string; mimeType?: string; url: string };

export function DocumentLibrary({ items }: { items: DocumentLibraryItem[] }) {
  return (
    <Card className="bg-card border border-border">
      <CardHeader className="pb-4">
        <CardTitle className="text-foreground">Bibliothèque de documents</CardTitle>
      </CardHeader>
      <CardContent className="p-6">
        {items.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            Aucun document dans la bibliothèque pour le moment.
          </p>
        ) : (
          <ul className="space-y-4">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center gap-4 rounded-xl border border-border bg-muted px-4 py-3 hover:bg-background"
              >
                {item.mimeType?.includes('folder') ? (
                  <Folder className="size-5 text-foreground" />
                ) : (
                  <FileText className="size-5 text-foreground" />
                )}
                <Link
                  href={item.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 truncate text-sm text-foreground hover:underline"
                >
                  {item.name}
                </Link>
                <Button asChild size="sm" variant="outline">
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Ouvrir
                  </a>
                </Button>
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
