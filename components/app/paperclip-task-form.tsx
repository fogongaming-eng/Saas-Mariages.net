'use client';

import { useActionState } from 'react';
import { Check, ExternalLink } from 'lucide-react';
import { SubmitButton } from '@/components/submit-button';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createPaperclipTaskAction, type PaperclipTaskState } from '@/app/(app)/dashboard/fondateur/paperclip/actions';

type IssueOption = { id: string; identifier?: string; title: string; status: string };
type AgentOption = { id: string; name: string; title?: string | null; status?: string | null };

function Notice({ state }: { state: PaperclipTaskState }) {
  return (
    <div aria-live="polite" className="space-y-2 text-sm">
      {state.error && (
        <p role="alert" className="text-destructive">
          {state.error}
        </p>
      )}
      {state.success && (
        <p role="status" className="text-success">
          {state.success}{' '}
          {state.issueId && <span>({state.issueId})</span>}
        </p>
      )}
    </div>
  );
}

export function PaperclipTaskForm({
  issues,
  agents,
  idempotencyKey,
  paperclipUrl,
}: {
  issues: IssueOption[];
  agents: AgentOption[];
  idempotencyKey: string;
  paperclipUrl: string;
}) {
  const [state, action] = useActionState(createPaperclipTaskAction, {});
  const openIssues = issues.filter((issue) => !['done', 'cancelled'].includes(issue.status));

  return (
    <form action={action} className="space-y-8">
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {/* Title & Basic Info */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="paperclip-title">Objectif</Label>
          <Input
            id="paperclip-title"
            name="title"
            maxLength={200}
            required
            placeholder="Ex. terminer la synchronisation Google Agenda"
            className="rounded-xl border border-border bg-card px-4 py-2 text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="paperclip-priority">Priorité</Label>
            <select
              id="paperclip-priority"
              name="priority"
              defaultValue="medium"
              className="h-10 w-full rounded-xl border border-border bg-card px-4 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="low">Basse</option>
              <option value="medium">Normale</option>
              <option value="high">Haute</option>
              <option value="critical">Critique</option>
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="paperclip-agent">Agent</Label>
            <select
              id="paperclip-agent"
              name="assigneeAgentId"
              defaultValue=""
              className="h-10 w-full rounded-xl border border-border bg-card px-4 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Non assignée</option>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Description */}
      <div className="space-y-2">
        <Label htmlFor="paperclip-description">Contexte et critères d’acceptation</Label>
        <textarea
          id="paperclip-description"
          name="description"
          maxLength={12000}
          rows={4}
          className="w-full rounded-xl border border-border bg-card px-4 py-2 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {/* Parent & Blockers */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="paperclip-parent">Sous-tâche de</Label>
          <select
            id="paperclip-parent"
            name="parentId"
            defaultValue=""
            className="h-10 w-full rounded-xl border border-border bg-card px-4 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Tâche principale</option>
            {openIssues.map((issue) => (
              <option key={issue.id} value={issue.id}>
                {issue.identifier ? `${issue.identifier} · ` : ''}
                {issue.title}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">Bloquée par</legend>
          {openIssues.length ? (
            <div className="max-h-36 space-y-2 overflow-y-auto rounded-xl border border-border bg-muted p-3">
              {openIssues.map((issue) => (
                <label key={issue.id} className="flex items-start gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    name="blockedByIssueId"
                    value={issue.id}
                    className="mt-1 accent-primary"
                  />
                  <span className="break-words">
                    {issue.identifier ? `${issue.identifier} · ` : ''}
                    {issue.title}
                  </span>
                </label>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-border px-4 py-2 text-sm text-muted-foreground">
              Aucune tâche existante.
            </p>
          )}
        </fieldset>
      </div>

      {/* Notice */}
      <Notice state={state} />

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-4">
        <SubmitButton className="rounded-xl">
          <Check className="h-4 w-4" /> Créer dans Paperclip
        </SubmitButton>
        <Button asChild variant="outline" className="rounded-xl">
          <a href={paperclipUrl} target="_blank" rel="noreferrer">
            <ExternalLink className="h-4 w-4" /> Ouvrir Paperclip
          </a>
        </Button>
      </div>
    </form>
  );
}
