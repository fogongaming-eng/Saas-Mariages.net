'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { X } from 'lucide-react';
import { MailDetailDrawer } from '@/components/app/mail-detail-drawer';
import { requalifyMail } from '@/app/(app)/dashboard/emails/actions';

type Row = {
  id: number;
  sender: string | null;
  subject: string | null;
  receivedAt: Date | string | null;
  createdAt: Date | string | null;
  category: string;
  decidedBy: string | null;
  reason: string | null;
  labeled: boolean;
  leadId: number | null;
  coupleName: string | null;
};

const CATEGORY_LABELS: Record<string, string> = {
  demande: 'Demandes',
  couple: 'Conversations',
  administratif: 'Administratif',
  publicite: 'PublicitÃ©s',
  autre: 'Autres',
};

export function EmailsTable({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Row | null>(null);
  const [categoryToUpdate, setCategoryToUpdate] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selected) {
      setCategoryToUpdate(null);
    }
  }, [selected]);

  const handleCategoryChange = (newCategory: string) => {
    setCategoryToUpdate(newCategory);
  };

  const confirmCategoryChange = async () => {
    if (!selected || !categoryToUpdate) return;
    await requalifyMail(selected.id, categoryToUpdate as any);
    setSelected(null);
    router.refresh();
  };

  return (

    <>
      <div className="overflow-hidden rounded-lg border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-left text-xs">
              <tr>
                <th className="px-4 py-3 font-medium sm:px-5">E-mail</th>
                <th className="hidden px-3 py-3 font-medium sm:table-cell">CatÃ©gorie</th>
                <th className="hidden px-3 py-3 font-medium md:table-cell">Tri par</th>
                <th className="hidden px-3 py-3 font-medium lg:table-cell">LibellÃ© Gmail</th>
                <th className="px-4 py-3 text-right font-medium sm:px-5">ReÃ§u</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((email) => (
                <tr
                  key={email.id}
                  className="hover:bg-muted/30 cursor-pointer"
                  onClick={() => setSelected(email)}
                >
                  <td className="max-w-0 px-4 py-3.5 sm:px-5">
                    <p className="truncate font-medium">{email.subject || '(sans objet)'}</p>
                    <p className="text-muted-foreground mt-1 truncate text-xs">
                      {email.sender || 'ExpÃ©diteur inconnu'}
                      {email.leadId && email.coupleName ? <> Â· Demande de {email.coupleName}</> : null}
                    </p>
                    {email.reason && <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">{email.reason}</p>}
                  </td>
                  <td className="hidden px-3 py-3.5 sm:table-cell">
                    <Badge variant={email.category === 'demande' ? 'success' : 'muted'}>
                      {CATEGORY_LABELS[email.category] ?? email.category}
                    </Badge>
                  </td>
                  <td className="text-muted-foreground hidden px-3 py-3.5 md:table-cell">{email.decidedBy ?? 'â€”'}</td>
                  <td className="hidden px-3 py-3.5 lg:table-cell">
                    {email.labeled ? <span className="text-success text-xs">PosÃ© dans Gmail</span> : <Badge variant="warning">Ã€ rÃ©essayer</Badge>}
                  </td>
                  <td className="text-muted-foreground whitespace-nowrap px-4 py-3.5 text-right text-xs sm:px-5">
                    {new Date(email.receivedAt ?? email.createdAt ?? Date.now()).toLocaleString('fr-FR')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        // @ts-ignore
        <MailDetailDrawer
          email={selected as any}
          onCategoryChange={handleCategoryChange}
          onConfirmCategory={confirmCategoryChange}
          categoryToUpdate={categoryToUpdate}
        />
      )}
    </>
  );
}
