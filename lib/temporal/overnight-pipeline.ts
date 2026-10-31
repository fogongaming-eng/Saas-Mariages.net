import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// Architecture et Blueprints de très haut niveau injectés à Qwen
const DEEP_BLUEPRINTS = {
  DOC_CANVAS: `
- Canevas flottant centré (Format Feuille A4 sombre haut de gamme) :
  max-w-4xl mx-auto my-10 bg-[#0B0F19]/90 border border-white/10 rounded-2xl p-14 shadow-[0_25px_70px_rgba(0,0,0,0.85)] backdrop-blur-2xl min-h-[850px]
- Barre d'outils suspendue (Sticky Header flottant avec backdrop-blur) :
  Boutons d'édition tactiles avec icônes Lucide (Bold, Italic, Heading1, Heading2, List, Quote, Separator).
- Typographie soignée : text-zinc-100, interligne généreux leading-relaxed, titres en font-semibold tracking-tight text-white.
- Widget IA discret en bas de page : Bouton glassmorphism flottant avec halo néon rose (#FF62B8) qui ouvre un volet de rédaction sans masquer le texte.`,

  SHEET_MATRIX: `
- Vraie table matricielle de calcul (Standard Airtable / Excel Dark) :
  Colonnes titrées A, B, C, D, E, F... avec fond bg-[#0F1422] et bordures border-white/10.
  Lignes numérotées 1 à 30 avec colonne d'indexation fixe à gauche.
- Barre de formule en haut (fx) :
  Badge de cellule active (ex: [B4] en vert émeraude ou rose néon) + Champ d'édition de la formule ou de la valeur en cours.
- Moteur de calcul pour devis mariage :
  Alignement automatique à droite des chiffres.
  Détection et calcul automatique du total si une colonne contient des montants.
- Cellule active avec surbrillance : ring-2 ring-indigo-500 shadow-[0_0_12px_rgba(99,102,241,0.4)].`,

  DRIVE_EXPLORER: `
- Interface Explorateur de fichiers type Linear / Raycast :
  Fil d'Ariane dynamique avec icônes par niveau.
  Cartes de fichiers en verre dépoli avec badges de statut (Doc Aumatly, Tableur Calcul, Dossier).
  Boutons d'actions rapides (Nouveau document, Nouveau tableur, Créer dossier) avec reflets au survol.`
};

const PHASES = [
  // --- CYCLE 1 : ARCHITECTURE VISUELLE ---
  {
    title: "Cycle 1.1 : Document Editor - Architecture Canvas Notion",
    file: "components/app/fichier-document-editor.tsx",
    prompt: `Refonds totalement components/app/fichier-document-editor.tsx en appliquant le Blueprint suivant :
${DEEP_BLUEPRINTS.DOC_CANVAS}
Conserve impérativement : { documentId, title, content } et saveFichierDocumentAction.`
  },
  {
    title: "Cycle 1.2 : Tableur - Grille Matricielle et Barre de Formule fx",
    file: "components/app/fichier-spreadsheet-editor.tsx",
    prompt: `Refonds totalement components/app/fichier-spreadsheet-editor.tsx en appliquant le Blueprint suivant :
${DEEP_BLUEPRINTS.SHEET_MATRIX}
Conserve impérativement : { documentId, title, sheetName, values } et saveFichierSheetAction.`
  },

  // --- CYCLE 2 : MÉTIER MARIAGE & CALCULS DYNAMIQUES ---
  {
    title: "Cycle 2.1 : Tableur - Calcul Automatique des Devis & Formatage Monétaire",
    file: "components/app/fichier-spreadsheet-editor.tsx",
    prompt: `Enrichis components/app/fichier-spreadsheet-editor.tsx :
Ajoute une ligne de totalisation en bas de tableau qui calcule automatiquement la somme des colonnes numériques (Total HT / TTC).
Ajoute un bouton de formatage rapide monétaire (€) et pourcentage (%).`
  },
  {
    title: "Cycle 2.2 : Document - Volet IA & Modèles de Contrats Mariage",
    file: "components/app/fichier-document-editor.tsx",
    prompt: `Améliore la zone de rédaction IA dans components/app/fichier-document-editor.tsx :
Crée des puces de prompts rapides pour prestataires de mariage :
- "Rédiger clauses d'acompte 30%"
- "Ajouter planning de la journée type"
- "Conditions météo / repli salle"
Intègre-les dans un menu accordéon élégant avec Framer Motion.`
  },

  // --- CYCLE 3 : HARMONISATION DE L'EXPLORATEUR DRIVE ---
  {
    title: "Cycle 3.1 : Drive Explorer - Design Système Linear / Raycast",
    file: "components/app/drive-explorer.tsx",
    prompt: `Sublime l'explorateur components/app/drive-explorer.tsx selon le blueprint :
${DEEP_BLUEPRINTS.DRIVE_EXPLORER}
Assure-toi que les clics ouvrent bien /dashboard/fichiers/doc/[id] et /sheet/[id].`
  },

  // --- CYCLE 4 : POLISSAGE ERGONOMIE & CLAVIER ---
  {
    title: "Cycle 4.1 : Tableur - Navigation Complète au Clavier (Flèches, Tab, Entrée)",
    file: "components/app/fichier-spreadsheet-editor.tsx",
    prompt: `Permets la navigation complète au clavier dans components/app/fichier-spreadsheet-editor.tsx :
- Flèches directionnelles pour changer de cellule.
- Touche Tab pour aller à droite, Shift+Tab pour aller à gauche.
- Touche Entrée pour descendre à la ligne suivante.
- Échap pour annuler la saisie en cours.`
  },
  {
    title: "Cycle 4.2 : Document - Sauvegarde Silencieuse (Cmd+S / Ctrl+S) & Export Pro",
    file: "components/app/fichier-document-editor.tsx",
    prompt: `Ajoute l'interception du raccourci clavier Ctrl+S / Cmd+S pour déclencher la sauvegarde sans recharger la page.
Ajoute un indicateur discret "Toutes les modifications sont enregistrées" qui s'estompe après 3 secondes.`
  }
];

async function callOllama(systemPrompt: string, userPrompt: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5 * 60 * 1000); // 5 min max par passe

  try {
    const res = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: 'qwen2.5-coder:7b',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ],
        stream: false,
        options: { num_ctx: 16384, temperature: 0.1 }
      })
    });
    const data = await res.json();
    return data.message?.content ?? '';
  } finally {
    clearTimeout(timeout);
  }
}

function extractFile(response: string): string | null {
  const regex = /<<<FILE:\s*([^\n>]+)>>>([\s\S]*?)<<<END_FILE>>>/;
  const match = regex.exec(response);
  return match ? match[2].trimStart() : null;
}

function testBuild(): { ok: boolean; log: string } {
  try {
    execSync('npm run build', { stdio: 'pipe', encoding: 'utf-8' });
    return { ok: true, log: '' };
  } catch (err: any) {
    return { ok: false, log: ((err.stdout || '') + '\n' + (err.stderr || '')).slice(-2500) };
  }
}

async function startOvernightEngine() {
  console.log('🌌 ========================================================');
  console.log('🌙 DÉMARRAGE DU MOTEUR D\'ÉVOLUTION NOCTURNE CONTINUE');
  console.log('   Périmètre : Document Editor, Tableur Matriciel, Drive UI');
  console.log('   Limite de sécurité : 5 min de réflexion max par étape');
  console.log('========================================================\n');

  const logPath = path.resolve(process.cwd(), 'EVOLUTION_LOG.md');
  fs.appendFileSync(logPath, `\n\n# 🌙 Session Intensive de Nuit - ${new Date().toLocaleString('fr-FR')}\n`, 'utf-8');

  for (let i = 0; i < PHASES.length; i++) {
    const phase = PHASES[i];
    console.log(`\n--------------------------------------------------------`);
    console.log(`🚀 [${i + 1}/${PHASES.length}] ${phase.title}`);
    console.log(`📄 Fichier : ${phase.file}`);
    console.log(`--------------------------------------------------------`);

    const fullPath = path.resolve(process.cwd(), phase.file);
    if (!fs.existsSync(fullPath)) {
      console.log(`⚠️ Fichier introuvable, étape passée.`);
      continue;
    }

    const backupCode = fs.readFileSync(fullPath, 'utf-8');
    let validated = false;
    let lastError = '';

    for (let attempt = 1; attempt <= 3; attempt++) {
      console.log(`🧠 Étape d'analyse Qwen (Tentative ${attempt}/3)...`);

      const sysPrompt = `Tu es Staff Principal Designer & Fullstack Engineer.
RÈGLE ABSOLUE : Tu dois renvoyer le code complet TypeScript du fichier sans tronquer, encadré strictement par :
<<<FILE: ${phase.file}>>>
// Code complet ici
<<<END_FILE>>>`;

      const userPrompt = `${phase.prompt}

${lastError ? `ATTENTION : La tentative précédente a échoué avec cette erreur de build :\n${lastError}\nCorrige spécifiquement cette erreur.` : ''}

Code actuel du fichier :
\`\`\`tsx
${backupCode}
\`\`\``;

      try {
        const response = await callOllama(sysPrompt, userPrompt);
        const newCode = extractFile(response);

        if (!newCode || newCode.length < 100) {
          console.log(`⚠️ Réponse incomplète ou format invalide, nouvelle tentative.`);
          continue;
        }

        fs.writeFileSync(fullPath, newCode, 'utf-8');
        console.log(`🧪 Test de validation (npm run build)...`);

        const build = testBuild();
        if (build.ok) {
          console.log(`✅ SUCCÈS ! Build validé pour : ${phase.title}`);
          try {
            execSync(`git add "${phase.file}"`, { stdio: 'ignore' });
            execSync(`git commit -m "feat(ui): ${phase.title}"`, { stdio: 'ignore' });
            console.log(`📦 Commit Git enregistré avec succès.`);
          } catch {}

          fs.appendFileSync(logPath, `- [${new Date().toLocaleTimeString('fr-FR')}] ✅ **${phase.title}** validé et commité.\n`, 'utf-8');
          validated = true;
          break;
        } else {
          console.log(`❌ Échec build, réinjection de l'erreur dans la boucle...`);
          lastError = build.log;
        }
      } catch (err: any) {
        console.log(`⚠️ Timeout ou interruption (5 min dépassées) :`, err.message);
      }
    }

    if (!validated) {
      console.log(`↩️ Restauration de l'état d'origine pour éviter toute régression.`);
      fs.writeFileSync(fullPath, backupCode, 'utf-8');
      fs.appendFileSync(logPath, `- [${new Date().toLocaleTimeString('fr-FR')}] ⚠️ **${phase.title}** : Annulé (restauré à l'état stable).\n`, 'utf-8');
    }

    // Pause de 15 secondes pour laisser refroidir le GPU/CPU
    await new Promise((r) => setTimeout(r, 15000));
  }

  console.log('\n🏁 TOUTES LES PHASES SONT TERMINÉES ! Vous pouvez inspecter les résultats.');
}

startOvernightEngine().catch(console.error);
