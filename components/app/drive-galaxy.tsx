'use client';

import * as React from 'react';
import { Minus, Plus, Scan } from 'lucide-react';
import {
  GALAXY_ROOT, KIND_COLORS, KIND_COLOR_VARS, KIND_LABELS, buildGalaxy, formatSize, kindColor, settle, tick, type Galaxy, type GalaxyNode,
} from '@/lib/drive/galaxy';
import type { DriveIndexItem } from '@/lib/drive/types';

type Camera = { x: number; y: number; k: number };
type Palette = { kinds: Record<string, string>; space: string; deep: string; soft: string; dim: string };

// Étoiles du fond : toujours les mêmes (graine fixe), pour un fond qui ne scintille pas d'un affichage à l'autre.
const STARS = Array.from({ length: 160 }, (_, n) => {
  const seed = Math.sin(n * 12.9898) * 43758.5453;
  const seed2 = Math.sin(n * 78.233) * 12345.6789;
  return { x: seed - Math.floor(seed), y: seed2 - Math.floor(seed2), size: 0.4 + ((n * 7) % 10) / 12, alpha: 0.12 + ((n * 13) % 10) / 28 };
});
const MAX_THUMBS = 160;

const date = (value: string | null) => value ? new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : null;

/** Couleurs de la charte lues dans la feuille de style (valeurs de secours si elle n'est pas lisible). */
function readPalette(): Palette {
  const style = typeof window === 'undefined' ? null : getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string) => style?.getPropertyValue(name).trim() || fallback;
  return {
    kinds: Object.fromEntries(Object.entries(KIND_COLOR_VARS).map(([kind, variable]) => [kind, read(variable, KIND_COLORS[kind]!)])),
    space: read('--tactile-l2', '#171717'),
    deep: read('--tactile-l0', '#050505'),
    soft: read('--tactile-soft', '#eaeaea'),
    dim: read('--tactile-dim', '#b9b9b9'),
  };
}

/**
 * Galaxie des fichiers (façon Obsidian) : chaque dossier est un astre, ses fichiers gravitent autour, colorés par sorte
 * et dimensionnés par leur poids ; en s'approchant, les photos et documents montrent leur miniature. Glisser pour se
 * déplacer, molette ou boutons pour zoomer, clic pour ouvrir.
 */
export function DriveGalaxy({ items, total, highlight = '', onOpen, onOpenFolder }: {
  items: DriveIndexItem[];
  /** Nombre d'éléments du Drive : au-delà de ce qui est dessiné, c'est signalé. */
  total?: number;
  highlight?: string;
  onOpen: (item: DriveIndexItem) => void;
  onOpenFolder: (item: DriveIndexItem) => void;
}) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const wrapper = React.useRef<HTMLDivElement>(null);
  const galaxy = React.useRef<Galaxy | null>(null);
  const camera = React.useRef<Camera>({ x: 0, y: 0, k: 1 });
  const hovered = React.useRef<GalaxyNode | null>(null);
  const frame = React.useRef<number | null>(null);
  const palette = React.useRef<Palette | null>(null);
  const thumbs = React.useRef(new Map<string, HTMLImageElement | 'failed'>());
  const [tip, setTip] = React.useState<{ node: GalaxyNode; x: number; y: number } | null>(null);
  const [truncated, setTruncated] = React.useState(false);
  const byId = React.useMemo(() => new Map(items.map((item) => [item.googleId, item])), [items]);
  const needle = highlight.trim().toLocaleLowerCase('fr-FR');
  const drawRef = React.useRef<() => void>(() => {});

  // Miniature d'un astre, chargée une fois (au plus MAX_THUMBS), seulement quand on s'approche.
  const thumbOf = (node: GalaxyNode): HTMLImageElement | null => {
    const known = thumbs.current.get(node.id);
    if (known === 'failed') return null;
    if (known) return known.complete && known.naturalWidth > 0 ? known : null;
    if (thumbs.current.size >= MAX_THUMBS) return null;
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => drawRef.current();
    image.onerror = () => thumbs.current.set(node.id, 'failed');
    image.src = `/api/drive/miniature/${encodeURIComponent(node.id)}`;
    thumbs.current.set(node.id, image);
    return null;
  };

  const draw = React.useCallback(() => {
    const element = canvas.current;
    const data = galaxy.current;
    if (!element || !data) return;
    const context = element.getContext('2d');
    if (!context) return;
    const colors = palette.current ?? (palette.current = readPalette());
    const ratio = window.devicePixelRatio || 1;
    const width = element.clientWidth;
    const height = element.clientHeight;
    if (element.width !== Math.round(width * ratio) || element.height !== Math.round(height * ratio)) {
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const background = context.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, Math.max(width, height) * 0.7);
    background.addColorStop(0, colors.space);
    background.addColorStop(1, colors.deep);
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
    context.fillStyle = colors.soft;
    for (const star of STARS) {
      context.globalAlpha = star.alpha;
      context.fillRect(star.x * width, star.y * height, star.size, star.size);
    }
    context.globalAlpha = 1;
    const { x, y, k } = camera.current;
    context.translate(width / 2 + x, height / 2 + y);
    context.scale(k, k);
    context.lineWidth = 1 / k;
    context.strokeStyle = colors.dim;
    context.globalAlpha = 0.16;
    context.beginPath();
    for (const link of data.links) {
      const a = data.nodes[link.source]!;
      const b = data.nodes[link.target]!;
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
    }
    context.stroke();
    context.globalAlpha = 1;
    const visible = (node: GalaxyNode) => {
      const sx = width / 2 + x + node.x * k;
      const sy = height / 2 + y + node.y * k;
      const r = node.radius * k;
      return sx > -r && sx < width + r && sy > -r && sy < height + r;
    };
    for (const node of data.nodes) {
      const color = colors.kinds[node.kind] ?? colors.kinds.other!;
      const match = needle.length >= 2 && node.name.toLocaleLowerCase('fr-FR').includes(needle);
      context.globalAlpha = needle.length >= 2 && !match && node.kind !== 'root' ? 0.25 : 1;
      context.shadowColor = color;
      context.shadowBlur = node.kind === 'folder' || node.kind === 'root' ? 18 : match ? 14 : 6;
      context.fillStyle = color;
      context.beginPath();
      context.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;
      // Illustration : la miniature dans l'astre, dès qu'il fait une dizaine de pixels à l'écran.
      if (node.thumb && node.radius * k >= 10 && visible(node)) {
        const image = thumbOf(node);
        if (image) {
          context.save();
          context.beginPath();
          context.arc(node.x, node.y, node.radius * 0.86, 0, Math.PI * 2);
          context.clip();
          const side = node.radius * 1.72;
          const scale = Math.max(side / image.naturalWidth, side / image.naturalHeight);
          const w = image.naturalWidth * scale;
          const h = image.naturalHeight * scale;
          context.drawImage(image, node.x - w / 2, node.y - h / 2, w, h);
          context.restore();
        }
      }
      if (match || hovered.current === node) {
        context.strokeStyle = colors.soft;
        context.lineWidth = 2 / k;
        context.beginPath();
        context.arc(node.x, node.y, node.radius + 3 / k, 0, Math.PI * 2);
        context.stroke();
        context.lineWidth = 1 / k;
      }
    }
    context.globalAlpha = 0.85;
    context.fillStyle = colors.soft;
    context.font = `${12 / k}px Inter, system-ui, sans-serif`;
    context.textAlign = 'center';
    for (const node of data.nodes) {
      // Petite galaxie : tous les noms ; grande : les dossiers, puis les fichiers en s'approchant.
      const label = node.kind === 'root' || (node.kind === 'folder' && k > 0.55) || k > 1.6 || data.nodes.length <= 40 || hovered.current === node;
      if (!label || !visible(node)) continue;
      const text = node.name.length > 28 ? `${node.name.slice(0, 27)}…` : node.name;
      context.fillText(text, node.x, node.y + node.radius + 13 / k);
    }
    context.globalAlpha = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needle]);
  drawRef.current = draw;

  // Nouvelle liste : la galaxie se forme sous les yeux (ou tout de suite si l'animation est réduite dans le système).
  React.useEffect(() => {
    const data = buildGalaxy(items.map((item) => ({
      googleId: item.googleId, parentGoogleId: item.parentGoogleId, name: item.name, kind: item.kind, size: item.size,
      modifiedAt: item.modifiedAt, hasThumbnail: item.hasThumbnail,
    })));
    galaxy.current = data;
    setTruncated(data.truncated);
    camera.current = { x: 0, y: 0, k: data.nodes.length > 250 ? 0.55 : data.nodes.length > 80 ? 0.8 : 1 };
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      settle(data);
      drawRef.current();
      return;
    }
    let alpha = 1;
    const step = () => {
      tick(data, alpha);
      tick(data, alpha);
      alpha *= 0.975;
      drawRef.current();
      if (alpha > 0.02) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [items]);

  React.useEffect(() => { draw(); }, [draw]);
  React.useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => drawRef.current());
    if (wrapper.current) observer.observe(wrapper.current);
    return () => observer.disconnect();
  }, []);

  const toWorld = (clientX: number, clientY: number) => {
    const rect = canvas.current!.getBoundingClientRect();
    const { x, y, k } = camera.current;
    return { x: (clientX - rect.left - rect.width / 2 - x) / k, y: (clientY - rect.top - rect.height / 2 - y) / k, px: clientX - rect.left, py: clientY - rect.top };
  };
  const nodeAt = (clientX: number, clientY: number) => {
    const data = galaxy.current;
    if (!data || !canvas.current) return null;
    const point = toWorld(clientX, clientY);
    let best: GalaxyNode | null = null;
    let bestDistance = Infinity;
    for (const node of data.nodes) {
      const distance = Math.hypot(node.x - point.x, node.y - point.y);
      if (distance < node.radius + 6 / camera.current.k && distance < bestDistance) {
        best = node;
        bestDistance = distance;
      }
    }
    return { node: best, point };
  };

  const drag = React.useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const zoom = (factor: number) => {
    camera.current.k = Math.min(5, Math.max(0.2, camera.current.k * factor));
    draw();
  };
  const hidden = (total ?? items.length) > items.length || truncated;

  return (
    <div className="space-y-3">
      <div ref={wrapper} className="relative overflow-hidden rounded-xl border border-border">
        <canvas
          ref={canvas}
          role="img"
          aria-label={`Galaxie de vos fichiers : ${items.length} éléments. La vue Liste les présente un par un.`}
          className="block h-[420px] w-full cursor-grab touch-none active:cursor-grabbing sm:h-[560px]"
          onPointerDown={(event) => {
            drag.current = { x: event.clientX, y: event.clientY, moved: false };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current) {
              const dx = event.clientX - drag.current.x;
              const dy = event.clientY - drag.current.y;
              if (Math.abs(dx) + Math.abs(dy) > 3) drag.current.moved = true;
              if (drag.current.moved) {
                camera.current.x += dx;
                camera.current.y += dy;
                drag.current.x = event.clientX;
                drag.current.y = event.clientY;
                setTip(null);
                draw();
              }
              return;
            }
            const found = nodeAt(event.clientX, event.clientY);
            if (found?.node !== hovered.current) {
              hovered.current = found?.node ?? null;
              draw();
            }
            setTip(found?.node ? { node: found.node, x: found.point.px, y: found.point.py } : null);
          }}
          onPointerUp={(event) => {
            const wasDrag = drag.current?.moved;
            drag.current = null;
            if (wasDrag) return;
            const found = nodeAt(event.clientX, event.clientY);
            if (!found?.node || found.node.id === GALAXY_ROOT) return;
            const item = byId.get(found.node.id);
            if (!item) return;
            if (item.kind === 'folder') onOpenFolder(item);
            else onOpen(item);
          }}
          onPointerLeave={() => {
            drag.current = null;
            hovered.current = null;
            setTip(null);
            draw();
          }}
          onWheel={(event) => zoom(event.deltaY < 0 ? 1.12 : 1 / 1.12)}
        />
        <div className="absolute top-3 right-3 flex flex-col gap-1">
          <button type="button" aria-label="Zoomer" onClick={() => zoom(1.25)} className="rounded-md border border-border bg-black/60 p-1.5 text-foreground/80 hover:text-foreground"><Plus className="size-4" /></button>
          <button type="button" aria-label="Dézoomer" onClick={() => zoom(0.8)} className="rounded-md border border-border bg-black/60 p-1.5 text-foreground/80 hover:text-foreground"><Minus className="size-4" /></button>
          <button type="button" aria-label="Recentrer" onClick={() => { camera.current = { x: 0, y: 0, k: 1 }; draw(); }} className="rounded-md border border-border bg-black/60 p-1.5 text-foreground/80 hover:text-foreground"><Scan className="size-4" /></button>
        </div>
        {tip && (
          <div
            className="pointer-events-none absolute z-10 w-56 overflow-hidden rounded-lg border border-border bg-black/85 text-xs text-foreground/80 shadow-xl"
            style={{ left: Math.max(8, Math.min(tip.x + 14, (wrapper.current?.clientWidth ?? 300) - 232)), top: Math.min(tip.y + 14, (wrapper.current?.clientHeight ?? 400) - 150) }}
          >
            {tip.node.thumb && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/drive/miniature/${encodeURIComponent(tip.node.id)}`} alt="" className="h-24 w-full object-cover" />
            )}
            <div className="px-3 py-2">
              <p className="truncate font-medium text-foreground">{tip.node.name}</p>
              <p>{tip.node.kind === 'root' ? 'Racine de votre Drive' : KIND_LABELS[tip.node.kind] ?? 'Fichier'}{tip.node.kind === 'folder' ? ` · ${tip.node.children} élément${tip.node.children > 1 ? 's' : ''}` : ''}</p>
              {tip.node.size ? <p>{formatSize(tip.node.size)}</p> : null}
              {date(tip.node.modifiedAt) ? <p>Modifié le {date(tip.node.modifiedAt)}</p> : null}
              {tip.node.kind !== 'root' && <p className="mt-1 text-muted-foreground">{tip.node.kind === 'folder' ? 'Clic : ouvrir le dossier' : 'Clic : voir le fichier'}</p>}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Légende">
        {Object.entries(KIND_LABELS).map(([kind, label]) => (
          <span key={kind} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: kindColor(kind) }} aria-hidden />{label}</span>
        ))}
        {hidden && <span>· Les dossiers et les fichiers les plus récents sont dessinés ; la vue Liste montre tout.</span>}
      </div>
    </div>
  );
}
