"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { TactileCard } from "@/components/ui/tactile-card";
import { TactileButton } from "@/components/ui/tactile-button";
import {
  TactileDialog,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogFooter,
  TactileDialogClose,
} from "@/components/ui/tactile-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type SignInTactileProps = {
  initialEmail?: string;
  onSubmit?: (email: string, password: string) => Promise<void>;
};

export default function PageDeConnexion({ initialEmail = "", onSubmit }: SignInTactileProps) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successOpen, setSuccessOpen] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);

  const submit = useCallback(async () => {
    if (loading) return;
    setError(null);
    if (!email.trim() || !password) {
      setError("Veuillez renseigner votre e-mail et votre mot de passe.");
      return;
    }
    setLoading(true);
    try {
      if (onSubmit) {
        await onSubmit(email, password);
      } else {
        await new Promise((r) => setTimeout(r, 900));
      }
      setSuccessOpen(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connexion impossible. Réessayez.");
    } finally {
      setLoading(false);
    }
  }, [email, password, loading, onSubmit]);

  // Raccourcis clavier : "/" focalise l'e-mail, Cmd/Ctrl+Enter soumet.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA");
      if (e.key === "/" && !isInput) {
        e.preventDefault();
        emailRef.current?.focus();
      }
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        void submit();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [submit]);

  return (
    <div className="tactile flex min-h-screen items-center justify-center bg-[var(--tactile-l0)] p-6">
      <TactileCard variant="default" accent="violet" glow className="w-full max-w-md">
        <div className="space-y-1 mb-6">
          <h1 className="text-2xl font-semibold text-[var(--tactile-soft)]">Bon retour parmi nous</h1>
          <p className="text-sm text-[var(--tactile-dim)]">Connectez-vous pour retrouver vos demandes.</p>
        </div>

        <form
            noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          aria-busy={loading}
        >
          <div className="space-y-2">
            <Label htmlFor="signin-email" className="text-[var(--tactile-soft)]">Adresse e-mail</Label>
            <Input
              id="signin-email"
              ref={emailRef}
              type="email"
              autoComplete="email"
              required
              maxLength={255}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vous@exemple.fr"
              className="bg-[var(--tactile-l1)] border-[var(--tactile-sep)] text-[var(--tactile-soft)] placeholder:text-[var(--tactile-muted)] focus-visible:ring-[var(--tactile-soft)]"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="signin-password" className="text-[var(--tactile-soft)]">Mot de passe</Label>
            <Input
              id="signin-password"
              type="password"
              autoComplete="current-password"
              required
              minLength={1}
              maxLength={100}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="bg-[var(--tactile-l1)] border-[var(--tactile-sep)] text-[var(--tactile-soft)] placeholder:text-[var(--tactile-muted)] focus-visible:ring-[var(--tactile-soft)]"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[var(--tactile-red)] bg-[var(--tactile-red)]/10 rounded-[var(--tactile-radius-sm)] px-3 py-2">
              {error}
            </p>
          )}

          <TactileButton
            type="submit"
            variant="accent"
            accent="violet"
            loading={loading}
            loadingText="Connexion en cours…"
            className="w-full"
          >
            Se connecter
          </TactileButton>

          <p className="text-xs text-[var(--tactile-muted)] text-center">
            Raccourcis : <kbd className="px-1.5 py-0.5 rounded border border-[var(--tactile-sep)] text-[var(--tactile-dim)]">/</kbd> e-mail ·{" "}
            <kbd className="px-1.5 py-0.5 rounded border border-[var(--tactile-sep)] text-[var(--tactile-dim)]">⌘/Ctrl+Enter</kbd> valider
          </p>
        </form>
      </TactileCard>

      <TactileDialog open={successOpen} onOpenChange={setSuccessOpen}>
        <TactileDialogContent accent="green" glow>
          <TactileDialogHeader>
            <TactileDialogTitle>Connexion réussie</TactileDialogTitle>
            <TactileDialogDescription>
              Bienvenue ! Redirection vers votre espace en cours…
            </TactileDialogDescription>
          </TactileDialogHeader>
          <TactileDialogFooter>
            <TactileDialogClose asChild>
              <TactileButton variant="quiet">Fermer</TactileButton>
            </TactileDialogClose>
          </TactileDialogFooter>
        </TactileDialogContent>
      </TactileDialog>
    </div>
  );
}
