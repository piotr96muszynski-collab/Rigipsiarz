// Parametry systemów prostymi słowami – do doboru i katalogu.
// Budowlaniec zna „EI 30” i „RA1”, ale osoba stawiająca ściankę raz w życiu już nie,
// dlatego w wynikach piszemy „ogień 30 min” i „wycisza 39 dB”, a oznaczenia z karty zostają w szczegółach.

import type { CeilingPick, WallPick } from '../calc/recommend';

/** Liczba bez zbędnych zer po przecinku: 3,3 · 3,25 · 3 */
export const num = (v: number, digits = 2) =>
  v
    .toFixed(digits)
    .replace(/\.?0+$/, '')
    .replace('.', ',');

/** Odmiana rzeczownika po liczebniku: 1 system, 2 systemy, 5 systemów, 22 systemy */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const d = n % 10;
  const t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

export const systemsCount = (n: number) => `${n} ${plural(n, 'system', 'systemy', 'systemów')}`;

/** Odporność ogniowa z karty (EI w minutach) */
export const fireWords = (ei: number) => `ogień ${ei} min`;
/** Izolacyjność akustyczna z karty (RA1 w dB) */
export const soundWords = (db: number) => `wycisza ${db} dB`;
/** Maksymalna wysokość, cm */
export const heightWords = (cm: number) => `do ${num(cm / 100)} m wys.`;
/** Grubość ściany lub zabudowy, mm → cm */
export const thicknessWords = (mm: number) => `${num(mm / 10, 1)} cm grubości`;

/** Najważniejsze cechy wyniku doboru ściany: wysokość, ogień, akustyka, grubość */
export function wallPickFacts(p: WallPick): string[] {
  const out: string[] = [];
  if (p.maxHeight) out.push(heightWords(p.maxHeight));
  if (p.fire) out.push(fireWords(p.fire));
  if (p.ra1) out.push(soundWords(p.ra1));
  out.push(thicknessWords(p.thickness));
  return out;
}

/** Druga linia wyniku: konstrukcja dla budowlańca (słupki, szerokość płyty od ściany do ściany) */
export function wallPickBuild(p: WallPick): string {
  if (p.system.frame === 'panel') return p.reasons[0] ?? '';
  if (p.system.frame === 'glued') return 'płyta na klej, bez profili';
  if (p.system.frame === 'point-fix') return 'na łącznikach, bez profili';
  if (p.system.frame === 'cd-lining' || p.system.frame === 'hat-lining') return `profile co ${p.studSpacing} cm`;
  return `słupki${p.doubleStuds ? ' podwójne' : ''} co ${p.studSpacing} cm`;
}

/** Cechy wyniku doboru sufitu lub poddasza */
export function ceilingPickFacts(p: CeilingPick, spanCm?: number): string[] {
  const out: string[] = [];
  if (spanCm) out.push(`rozpiętość do ${num(spanCm / 100)} m`);
  if (p.fire) out.push(fireWords(p.fire));
  if (p.variant?.thickness) out.push(`${num(p.variant.thickness / 10, 1)} cm zabudowy`);
  return out;
}
