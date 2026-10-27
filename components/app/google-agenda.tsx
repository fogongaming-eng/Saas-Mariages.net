'use client';
import React, { useState, useEffect } from 'react';
import { CalendarEvent } from '@/lib/agenda/overlap';

export function GoogleAgendaEngine() {
  const [mounted, setMounted] = useState(false);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [view, setView] = useState<'month' | 'week' | 'day'>('week');

  useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;

  return (
    <div className="p-6 bg-[#090D16] text-white rounded-2xl border border-white/10">
      <div className="flex gap-2 mb-4">
        <button onClick={() => setView('month')} className="px-3 py-1 bg-white/10 rounded">Mois</button>
        <button onClick={() => setView('week')} className="px-3 py-1 bg-white/10 rounded">Semaine</button>
        <button onClick={() => setView('day')} className="px-3 py-1 bg-white/10 rounded">Jour</button>
      </div>
      <p className="text-sm text-zinc-400">Vue active : {view}</p>
    </div>
  );
}
