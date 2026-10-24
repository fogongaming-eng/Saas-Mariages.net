'use client';

import { useActionState, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { SubmitButton } from '@/components/submit-button';
import type { Template } from '@/lib/db/schema';
import { deleteTemplateAction, saveTemplateAction } from '../actions';

function Editor({ template, onDone }: { template?: Template; onDone: () => void }) {
  const [state, action] = useActionState(async (previous: Parameters<typeof saveTemplateAction>[0], formData: FormData) => {
    const result = await saveTemplateAction(previous, formData);
    if (result.success) onDone();
    return result;
  }, {});
  return (
    <form action={action} className="space-y-3">
      {template && <input type="hidden" name="id" value={template.id} />}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
        <div className="space-y-1.5"><Label htmlFor="name">Nom</Label><Input id="name" name="name" defaultValue={template?.name} required maxLength={100} /></div>
        <div className="space-y-1.5"><Label htmlFor="kind">Type</Label><Select id="kind" name="kind" defaultValue={template?.kind ?? 'reponse'}><option value="reponse">Réponse</option><option value="relance">Relance</option></Select></div>
      </div>
      <div className="space-y-1.5"><Label htmlFor="subject">Objet</Label><Input id="subject" name="subject" defaultValue={template?.subject} required maxLength={255} /></div>
      <div className="space-y-1.5"><Label htmlFor="body">Message</Label><Textarea id="body" name="body" defaultValue={template?.body} required rows={10} className="leading-relaxed" /></div>
      {state.error && <p className="text-destructive text-sm">{state.error}</p>}
      <div className="flex gap-2"><SubmitButton size="sm">Enregistrer</SubmitButton><Button type="button" variant="ghost" size="sm" onClick={onDone}>Annuler</Button></div>
    </form>
  );
}

export function TemplateList({ templates }: { templates: Template[] }) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  return (
    <div className="space-y-4">
      {templates.map((template) => (
        <div key={template.id} className="bg-card rounded-2xl border p-5">
          {editing === template.id ? <Editor template={template} onDone={() => setEditing(null)} /> : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{template.name} <Badge variant={template.kind === 'relance' ? 'warning' : 'secondary'} className="ml-1">{template.kind === 'relance' ? 'Relance' : 'Réponse'}</Badge></p>
                  <p className="text-muted-foreground mt-0.5 text-sm">{template.subject}</p>
                </div>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label="Modifier" onClick={() => setEditing(template.id)}><Pencil /></Button>
                  <form action={deleteTemplateAction}><input type="hidden" name="id" value={template.id} /><Button variant="ghost" size="icon" aria-label="Supprimer" type="submit"><Trash2 /></Button></form>
                </div>
              </div>
              <p className="text-muted-foreground mt-3 line-clamp-3 text-sm whitespace-pre-wrap">{template.body}</p>
            </>
          )}
        </div>
      ))}
      {editing === 'new' ? <div className="bg-card rounded-2xl border p-5"><Editor onDone={() => setEditing(null)} /></div> : <Button variant="outline" onClick={() => setEditing('new')}><Plus /> Nouveau modèle</Button>}
    </div>
  );
}
