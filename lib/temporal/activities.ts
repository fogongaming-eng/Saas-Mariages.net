import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// 1. Audit des pages disponibles
export async function listAppPages(): Promise<string[]> {
  const pages: string[] = [];
  function scan(dir: string) {
    for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, item.name);
      if (item.isDirectory() && !item.name.startsWith('.') && item.name !== 'node_modules') {
        scan(full);
      } else if (item.isFile() && item.name === 'page.tsx') {
        pages.push(full.replace(process.cwd() + path.sep, ''));
      }
    }
  }
  scan(path.resolve(process.cwd(), 'app'));
  return pages;
}

// 2. Lecture du code d'une page
export async function readPageCode(filePath: string): Promise<string> {
  const full = path.resolve(process.cwd(), filePath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf-8') : '';
}

// 3. Cerveau d'Analyse & Critique Design (Benchmark Uiverse, Grainient, Supahero, Open Design)
export async function critiqueAndPlanImprovements(filePath: string, code: string): Promise<string> {
  const systemPrompt = `Tu es Principal Product Designer & Staff Engineer spécialisé en UI/UX SaaS haut de gamme (thème Dark Luxury).
Tu as en mémoire les bibliothèques suivantes :
- Grainient.supply : Mesh gradients sombres (#090D16, #0D111C), grain de fond subtil, contraste premium.
- Uiverse.io : Micro-animations, boutons à reflets néon, cartes en glassmorphism (backdrop-blur-md, border-white/10), toggles élégants.
- Supahero.io & Originkit.dev : Headers épurés, cartes de métriques vivantes, indicateurs de statut dynamiques.
- Open Design : Accessibilité WAI-ARIA stricte, cohérence typographique (text-white/zinc-100), absence de text-gray-900 sur fond noir.

Mission :
Analyse la page suivante : "${filePath}".
Identifie :
1. Ce qui manque visuellement (contraste, profondeur, micro-animations, espacements).
2. Ce qui manque fonctionnellement (raccourcis, filtres, feedback utilisateur, clarté des statuts).
Génère le code complet amélioré de ce fichier dans le format :
<<<FILE: ${filePath}>>>
// Code Next.js / TypeScript complet réhaussé
<<<END_FILE>>>`;

  const res = await fetch('http://localhost:11434/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'qwen2.5-coder:7b',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Voici le code actuel de ${filePath} :\n\n${code}` }
      ],
      stream: false,
      options: { num_ctx: 16384, temperature: 0.2 }
    })
  });
  const data = await res.json();
  return data.message.content;
}

// 4. Écriture du code sur le disque
export async function applyFileEdits(aiOutput: string): Promise<number> {
  const regex = /<<<FILE:\s*([^\n>]+)>>>([\s\S]*?)<<<END_FILE>>>/g;
  let match;
  let count = 0;
  while ((match = regex.exec(aiOutput)) !== null) {
    const relPath = match[1].trim();
    const content = match[2].trimStart();
    const fullPath = path.resolve(process.cwd(), relPath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content, 'utf-8');
    count++;
  }
  return count;
}

// 5. Juge du build
export async function testBuildStatus(): Promise<{ success: boolean; error: string }> {
  try {
    execSync('npm run build', { stdio: 'pipe', encoding: 'utf-8', shell: true });
    return { success: true, error: '' };
  } catch (err: any) {
    return { success: false, error: ((err.stdout || '') + '\n' + (err.stderr || '')).slice(-2000) };
  }
}

// 6. Mémoire produit : Journal d'évolution
export async function logEvolution(page: string, status: string): Promise<void> {
  const logFile = path.resolve(process.cwd(), 'EVOLUTION_LOG.md');
  const entry = `- [${new Date().toLocaleTimeString()}] **${page}** : ${status}\n`;
  fs.appendFileSync(logFile, entry, 'utf-8');
}
