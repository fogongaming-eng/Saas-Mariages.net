export interface CalendarEvent {
  id: string;
  title: string;
  coupleName?: string;
  start: Date;
  end: Date;
  category: 'confirmed' | 'option' | 'call' | 'blocked';
  location?: string;
  allDay?: boolean;
  notes?: string;
}

export interface PositionedEvent extends CalendarEvent {
  topPercent: number;
  heightPercent: number;
  leftPercent: number;
  widthPercent: number;
}

export function computeEventLayout(events: CalendarEvent[], dayStartHour = 8, dayEndHour = 22): PositionedEvent[] {
  const totalMinutes = (dayEndHour - dayStartHour) * 60;
  const timed = events.filter((e) => !e.allDay);
  if (timed.length === 0) return [];

  const sorted = [...timed].sort((a, b) => a.start.getTime() - b.start.getTime());
  const columns: CalendarEvent[][] = [];

  for (const ev of sorted) {
    let placed = false;
    for (let i = 0; i < columns.length; i++) {
      const last = columns[i][columns[i].length - 1];
      if (ev.start.getTime() >= last.end.getTime()) {
        columns[i].push(ev);
        placed = true;
        break;
      }
    }
    if (!placed) columns.push([ev]);
  }

  const numCols = columns.length;
  const positioned: PositionedEvent[] = [];

  columns.forEach((col, colIdx) => {
    for (const ev of col) {
      const startMin = (ev.start.getHours() - dayStartHour) * 60 + ev.start.getMinutes();
      const durMin = Math.max(30, (ev.end.getTime() - ev.start.getTime()) / 60000);
      const topPercent = Math.max(0, Math.min(100, (startMin / totalMinutes) * 100));
      const heightPercent = Math.min(100 - topPercent, (durMin / totalMinutes) * 100);
      const widthPercent = 100 / numCols;
      const leftPercent = colIdx * widthPercent;
      positioned.push({ ...ev, topPercent, heightPercent, leftPercent, widthPercent });
    }
  });

  return positioned;
}
