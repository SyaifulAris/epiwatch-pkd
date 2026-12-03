// All operational times use Asia/Kuala_Lumpur (UTC+8, no DST).
import type { Lang, PeriodKey } from './types';

export const TZ = 'Asia/Kuala_Lumpur';
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
const KL = 8 * HOUR;

const toMs = (t: number | string | Date) => (typeof t === 'number' ? t : new Date(t).getTime());

/** Calendar date (YYYY-MM-DD) in Kuala Lumpur. */
export function klDate(t: number | string | Date): string {
  return new Date(toMs(t) + KL).toISOString().slice(0, 10);
}
export function klTime(t: number | string | Date): string {
  return new Date(toMs(t) + KL).toISOString().slice(11, 16);
}
export function klDateTime(t: number | string | Date | null | undefined): string {
  if (t == null) return '—';
  const ms = toMs(t);
  if (isNaN(ms)) return '—';
  return `${fmtDate(klDate(ms))} ${klTime(ms)}`;
}
export function klHourLabel(t: number | string): string {
  return klTime(t).replace(':', '') + 'H';
}
/** Epoch ms for 00:00 KL of a date string. */
export function klMidnight(date: string): number {
  return Date.parse(`${date}T00:00:00+08:00`);
}
export function klAt(date: string, hhmm: string): number {
  const [h, m] = hhmm.split(':');
  return Date.parse(`${date}T${h.padStart(2, '0')}:${(m ?? '0').padStart(2, '0')}:00+08:00`);
}
const utc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export function addDays(date: string, n: number): string {
  return new Date(utc(date) + n * DAY).toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((utc(b) - utc(a)) / DAY);
}
export function fmtDate(date: string | null | undefined): string {
  if (!date) return '—';
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

export const MONTHS: Record<Lang, string[]> = {
  ms: ['Januari', 'Februari', 'Mac', 'April', 'Mei', 'Jun', 'Julai', 'Ogos', 'September', 'Oktober', 'November', 'Disember'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};
export const DAYS: Record<Lang, string[]> = {
  ms: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
};
export function fmtDateLong(date: string, lang: Lang = 'ms'): string {
  return `${+date.slice(8, 10)} ${MONTHS[lang][+date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;
}
export function dayName(date: string, lang: Lang = 'ms'): string {
  return DAYS[lang][new Date(utc(date)).getUTCDay()];
}

/* ---------- MOH epidemiological calendar ----------
 * Epidemiological weeks run Sunday–Saturday. ME 1 is the week that contains 4 January
 * (equivalently, the first Sunday–Saturday week with at least four days in the new year).
 * Verified against MOH/JKN publications: ME 52/2025 = 21–27 Dec 2025, ME 53/2025 = 28 Dec 2025–3 Jan 2026,
 * ME 1/2026 = 4–10 Jan 2026. Official overrides can be supplied per year if the State/MOH calendar differs.
 */
export const EPI_OVERRIDES: Record<number, string> = {};
export function week1Start(year: number): string {
  if (EPI_OVERRIDES[year]) return EPI_OVERRIDES[year];
  const jan4 = Date.UTC(year, 0, 4);
  const dow = new Date(jan4).getUTCDay();
  return new Date(jan4 - dow * DAY).toISOString().slice(0, 10);
}
export interface EpiWeek { year: number; week: number; start: string; end: string }
export function epiWeek(date: string): EpiWeek {
  const y = +date.slice(0, 4);
  let year = y;
  if (date < week1Start(y)) year = y - 1;
  else if (date >= week1Start(y + 1)) year = y + 1;
  const s = week1Start(year);
  const week = Math.floor(daysBetween(s, date) / 7) + 1;
  const start = addDays(s, (week - 1) * 7);
  return { year, week, start, end: addDays(start, 6) };
}
export function epiWeekRange(year: number, week: number): { start: string; end: string } {
  const start = addDays(week1Start(year), (week - 1) * 7);
  return { start, end: addDays(start, 6) };
}
export function weeksInEpiYear(year: number): number {
  return daysBetween(week1Start(year), week1Start(year + 1)) / 7;
}
export function epiLabel(w: { year: number; week: number }): string {
  return `ME ${w.week}/${w.year}`;
}

export function periodRange(key: PeriodKey, today: string, from?: string, to?: string): { from: string; to: string } {
  switch (key) {
    case 'today':
      return { from: today, to: today };
    case 'yesterday': {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case '7d':
      return { from: addDays(today, -6), to: today };
    case '14d':
      return { from: addDays(today, -13), to: today };
    case '30d':
      return { from: addDays(today, -29), to: today };
    case 'this_week':
      return { from: epiWeek(today).start, to: today };
    case 'prev_week': {
      const w = epiWeek(addDays(epiWeek(today).start, -1));
      return { from: w.start, to: w.end };
    }
    case 'this_month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'ytd':
      return { from: week1Start(epiWeek(today).year), to: today };
    case 'custom':
      return { from: from || addDays(today, -29), to: to || today };
    default:
      return { from: '1900-01-01', to: '2999-12-31' };
  }
}

/** Scheduled synchronisation slots (backend cron: 0 8, 0 13, 0 17, 30 23 * * * Asia/Kuala_Lumpur). */
export const SYNC_SLOTS = ['08:00', '13:00', '17:00', '23:30'];
export function nextSlotAfter(ms: number): number {
  let d = klDate(ms);
  for (let i = 0; i < 3; i++) {
    for (const s of SYNC_SLOTS) {
      const t = klAt(d, s);
      if (t > ms) return t;
    }
    d = addDays(d, 1);
  }
  return ms + DAY;
}
export function slotsBetween(fromMs: number, toMs: number): { ms: number; slot: string }[] {
  const out: { ms: number; slot: string }[] = [];
  let d = klDate(fromMs);
  const last = klDate(toMs);
  while (d <= last) {
    for (const s of SYNC_SLOTS) {
      const t = klAt(d, s);
      if (t > fromMs && t <= toMs) out.push({ ms: t, slot: s.replace(':', '') });
    }
    d = addDays(d, 1);
  }
  return out;
}
