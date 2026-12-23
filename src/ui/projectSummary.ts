// Opis projektu na liście prostymi słowami: „3 ściany, 1 sufit”, „okładziny 4 ścian”, „pusty”.
import type { Project } from '../model/types';

/** Odmiana liczebnika: 1 ściana, 2 ściany, 5 ścian, 22 ściany */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10;
  const t = n % 100;
  const w = n === 1 ? one : d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
  return `${n} ${w}`;
}

export function projectSummary(p: Project): string {
  const parts: string[] = [];
  const fresh = p.walls.filter((w) => w.kind !== 'existing');
  const lined = p.walls.filter((w) => w.kind === 'existing' && w.linings?.length);
  if (fresh.length) {
    const doors = fresh.reduce((a, w) => a + w.openings.filter((o) => o.kind === 'door').length, 0);
    parts.push(fresh.length === 1 && doors ? `1 ściana z drzwiami` : plural(fresh.length, 'ściana', 'ściany', 'ścian'));
  }
  if (lined.length) parts.push(`okładziny ${plural(lined.length, 'ściany', 'ścian', 'ścian')}`);
  if (p.ceilings.length) parts.push(plural(p.ceilings.length, 'sufit', 'sufity', 'sufitów'));
  const attics = p.attics?.length ?? 0;
  if (attics) parts.push(attics === 1 ? 'poddasze' : plural(attics, 'poddasze', 'poddasza', 'poddaszy'));
  return parts.length ? parts.join(', ') : 'pusty – narysuj plan';
}
