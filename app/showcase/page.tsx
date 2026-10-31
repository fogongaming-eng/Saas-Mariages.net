"use client";

import { useState } from "react";

import { TactileCard } from "@/components/ui/tactile-card";
import { TactileFolder } from "@/components/ui/tactile-folder";
import { TactileButton } from "@/components/ui/tactile-button";
import {
  TactileDialog,
  TactileDialogTrigger,
  TactileDialogContent,
  TactileDialogHeader,
  TactileDialogTitle,
  TactileDialogDescription,
  TactileDialogFooter,
  TactileDialogClose,
} from "@/components/ui/tactile-dialog";

const ACCENTS = [
  "blue",
  "cyan",
  "violet",
  "pink",
  "magenta",
  "red",
  "orange",
  "yellow",
  "green",
  "teal",
  "indigo",
  "iris",
] as const;

export default function ShowcasePage() {
  const [loading, setLoading] = useState(false);

  return (
    <div className="tactile min-h-screen bg-[var(--tactile-l0)] text-[var(--tactile-soft)] p-8">
      <div className="max-w-6xl mx-auto space-y-12">
        <header className="space-y-2">
          <h1 className="text-3xl font-semibold">Tactile Design System — Showcase</h1>
          <p className="text-[var(--tactile-dim)]">
            Dark Tactile Chromatic · L0-L4 · 12 accents · micro-tactile press
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-xl font-medium">TactileCard · 12 accents</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {ACCENTS.map((accent) => (
              <TactileCard key={accent} accent={accent} glow interactive>
                <div className="text-sm font-medium capitalize">{accent}</div>
                <div className="text-xs text-[var(--tactile-dim)] mt-1">
                  L2 surface · E1 · hover lift
                </div>
              </TactileCard>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-medium">TactileCard · variants</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <TactileCard variant="default">
              <div className="font-medium">Default</div>
              <div className="text-xs text-[var(--tactile-dim)]">L2 · E1</div>
            </TactileCard>
            <TactileCard variant="selected" accent="violet" glow>
              <div className="font-medium">Selected</div>
              <div className="text-xs text-[var(--tactile-dim)]">L2 · E2 · accent ring</div>
            </TactileCard>
            <TactileCard variant="quiet">
              <div className="font-medium">Quiet</div>
              <div className="text-xs text-[var(--tactile-dim)]">L1 · E0</div>
            </TactileCard>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-medium">TactileButton · états</h2>
          <div className="flex flex-wrap items-center gap-3">
            <TactileButton variant="primary">Primary</TactileButton>
            <TactileButton variant="secondary">Secondary</TactileButton>
            <TactileButton variant="quiet">Quiet</TactileButton>
            <TactileButton variant="destructive">Destructive</TactileButton>
            <TactileButton variant="accent" accent="violet">
              Accent violet
            </TactileButton>
            <TactileButton disabled>Disabled</TactileButton>
            <TactileButton
              loading={loading}
              onClick={() => {
                setLoading(true);
                setTimeout(() => setLoading(false), 1500);
              }}
            >
              {loading ? "Chargement…" : "Loading demo"}
            </TactileButton>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <TactileButton size="sm">Small</TactileButton>
            <TactileButton size="md">Medium</TactileButton>
            <TactileButton size="lg">Large</TactileButton>
            <TactileButton size="icon" aria-label="icon">
              +
            </TactileButton>
          </div>
        </section>

        <section className="space-y-4">
          <h2 className="text-xl font-medium">TactileDialog · L3 modal</h2>
          <TactileDialog>
            <TactileDialogTrigger asChild>
              <TactileButton>Ouvrir la modale</TactileButton>
            </TactileDialogTrigger>
            <TactileDialogContent accent="violet" glow>
              <TactileDialogHeader>
                <TactileDialogTitle>Modale tactile L3</TactileDialogTitle>
                <TactileDialogDescription>
                  Backdrop blur L0 · surface L3 translucide · ombre E3 · glow violet.
                </TactileDialogDescription>
              </TactileDialogHeader>
              <p className="text-sm text-[var(--tactile-dim)]">
                Ferme avec le bouton, Escape ou le clic sur le backdrop.
              </p>
              <TactileDialogFooter>
                <TactileDialogClose asChild>
                  <TactileButton variant="quiet">Fermer</TactileButton>
                </TactileDialogClose>
                <TactileButton variant="accent" accent="violet">
                  Confirmer
                </TactileButton>
              </TactileDialogFooter>
            </TactileDialogContent>
          </TactileDialog>
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-medium">TactileFolder · dossiers skeuomorphiques</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <TactileFolder variant="light" title="Mariage" description="Dossier papier clair" action="+" art="linear-gradient(135deg, #875bff, #50e4f2)">
              <p className="text-xs opacity-70">Feuilles inclinées · biseau lumineux</p>
            </TactileFolder>
            <TactileFolder variant="dark" title="Contrats" description="Variante graphite" action="···">
              <p className="text-xs opacity-70">Ombres profondes</p>
            </TactileFolder>
            <TactileFolder variant="stack" title="Archives" description="Variante émeraude" action="+" art="linear-gradient(135deg, #65e6a0, #39cdbb)" />
          </div>
        </section>
      </div>
    </div>
  );
}
