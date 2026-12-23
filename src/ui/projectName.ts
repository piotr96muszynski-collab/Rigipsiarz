import { dist, isNewWall, wallEnds } from '../geometry/geometry';
import type { Point, Project, Wall } from '../model/types';
import { planCounts } from './planStatus';
import { wallThickness } from './wallStyle';

/**
 * Nazwa nadana przez aplikację („Pokój 3,6 × 4,2”, „Nowy projekt”) idzie za wymiarami z planu.
 * Nazwy wpisanej ręcznie nie ruszamy nigdy.
 */

/** Wymiar w metrach jak w nazwach szybkiego wyliczenia: 360 → „3,6”, 425 → „4,25” */
const m = (cm: number) => String(Math.round(cm) / 100).replace('.', ',');
const dims = (a: number, b: number) => `${m(a)} × ${m(b)}`;

/** Nazwy, które mogła nadać aplikacja (projekty zapisane przed znacznikiem `autoName`) */
const AUTO_RE = /^(Nowy projekt|(Ściana|Pokój|Okładziny|Sufit|Poddasze) \d+(,\d+)? × \d+(,\d+)?|Plan: .+)$/;

/** Czy nazwę nadała aplikacja (wtedy wolno ją zmieniać razem z wymiarami) */
export function isAutoName(p: Project): boolean {
  return p.autoName ?? AUTO_RE.test(p.name);
}

function bbox(pts: Point[]) {
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), minX: Math.min(...xs), minY: Math.min(...ys) };
}

/** Cztery ściany zamknięte w prostokąt (osie poziome i pionowe) – zwraca jego wymiary po osiach */
function rectangle(p: Project, walls: Wall[]): { w: number; h: number } | null {
  if (walls.length !== 4) return null;
  const ids = new Set(walls.flatMap((w) => [w.a, w.b]));
  if (ids.size !== 4) return null;
  // każdy narożnik należy do dokładnie dwóch ścian
  for (const id of ids) if (walls.filter((w) => w.a === id || w.b === id).length !== 2) return null;
  const pts = walls.flatMap((w) => wallEnds(p, w));
  const b = bbox(pts);
  const tol = 1;
  const onCorner = (q: Point) =>
    (Math.abs(q.x - b.minX) < tol || Math.abs(q.x - b.minX - b.w) < tol) && (Math.abs(q.y - b.minY) < tol || Math.abs(q.y - b.minY - b.h) < tol);
  if (!pts.every(onCorner) || b.w < tol || b.h < tol) return null;
  return { w: b.w, h: b.h };
}

/** Nazwa wynikająca z tego, co jest na planie */
export function autoName(p: Project): string {
  // mur stawiany automatycznie za okładziną nie zmienia tego, czym jest projekt
  const walls = p.walls.filter((w) => !w.backing);
  const fresh = walls.filter(isNewWall);
  const existing = walls.filter((w) => !isNewWall(w));
  const attics = p.attics ?? [];
  const ceilings = p.ceilings;

  if (!walls.length && !ceilings.length && !attics.length) return 'Nowy projekt';
  if (!walls.length && !ceilings.length && attics.length === 1) return `Poddasze ${dims(attics[0].width, attics[0].length)}`;
  if (!walls.length && !attics.length && ceilings.length === 1) {
    const b = bbox(ceilings[0].points);
    return `Sufit ${dims(b.w, b.h)}`;
  }
  if (!attics.length && ceilings.length <= 1) {
    if (fresh.length === 1 && !existing.length && !ceilings.length) {
      const w = fresh[0];
      return `Ściana ${dims(dist(...wallEnds(p, w)), w.height)}`;
    }
    if (fresh.length === 4 && !existing.length) {
      const r = rectangle(p, fresh);
      if (r) {
        // wymiar w świetle: osie ścianek leżą pół grubości na zewnątrz
        const t = fresh.reduce((s, w) => s + wallThickness(w), 0) / 4;
        return `Pokój ${dims(r.w - t, r.h - t)}`;
      }
    }
    if (existing.length === 4 && !fresh.length && existing.some((w) => w.linings?.length)) {
      const r = rectangle(p, existing);
      if (r) return `Okładziny ${dims(r.w, r.h)}`;
    }
  }
  return `Plan: ${planCounts({ walls: fresh.length, existing: existing.length, ceilings: ceilings.length, attics: attics.length })}`;
}

/** Po zmianie projektu: nazwa nadana przez aplikację nadąża za wymiarami, ręczna zostaje */
export function refreshAutoName(p: Project): Project {
  if (!isAutoName(p)) return p;
  const name = autoName(p);
  return name === p.name ? p : { ...p, name };
}
