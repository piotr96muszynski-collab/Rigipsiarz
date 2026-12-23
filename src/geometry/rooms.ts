import type { Point, Project, Wall } from '../model/types';
import { isNewWall, nodeMap, pointInPolygon, polygonArea, projectOnSegment } from './geometry';

/**
 * Szuka najmniejszego zamkniętego obrysu ścian zawierającego punkt (np. do utworzenia sufitu
 * „z pomieszczenia”). Działa na grafie węzłów i ścian – ściany muszą łączyć się w węzłach.
 */
/** Wszystkie zamknięte obrysy w grafie ścian (z obrysem zewnętrznym), jako ciągi węzłów */
function faces(p: Project): { ids: string[]; poly: Point[] }[] {
  const out: { ids: string[]; poly: Point[] }[] = [];
  const nodes = nodeMap(p);
  const adj = new Map<string, string[]>();
  const link = (u: string, v: string) => {
    if (u === v || adj.get(u)?.includes(v)) return;
    adj.set(u, [...(adj.get(u) ?? []), v]);
    adj.set(v, [...(adj.get(v) ?? []), u]);
  };
  for (const w of p.walls) {
    const a = nodes.get(w.a);
    const b = nodes.get(w.b);
    if (!a || !b) continue;
    // Ściana działowa dochodząca do środka innej ściany (trójnik) dzieli ją w grafie –
    // dzięki temu pokój podzielony działówką daje dwa osobne obrysy.
    const onWall = p.nodes
      .filter((n) => n.id !== w.a && n.id !== w.b)
      .map((n) => ({ n, pr: projectOnSegment(n, a, b) }))
      .filter(({ pr }) => pr.d < 2 && pr.t > 0.001 && pr.t < 0.999)
      .sort((x, y) => x.pr.t - y.pr.t)
      .map(({ n }) => n.id);
    const chain = [w.a, ...onWall, w.b];
    for (let i = 0; i + 1 < chain.length; i++) link(chain[i], chain[i + 1]);
  }
  const angle = (from: string, to: string) => {
    const a = nodes.get(from)!;
    const b = nodes.get(to)!;
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const visited = new Set<string>();
  for (const [u, vs] of adj) {
    for (const v of vs) {
      const key = `${u}>${v}`;
      if (visited.has(key)) continue;
      // obchodzenie ściany: na każdym węźle skręcamy możliwie najmocniej w prawo
      const face: string[] = [];
      let a = u;
      let b = v;
      let guard = 0;
      while (guard++ < 500) {
        const k = `${a}>${b}`;
        if (visited.has(k)) break;
        visited.add(k);
        face.push(a);
        const back = angle(b, a);
        const candidates = (adj.get(b) ?? []).filter((c) => c !== a || (adj.get(b) ?? []).length === 1);
        let next: string | null = null;
        let bestTurn = Infinity;
        for (const c of candidates) {
          let turn = angle(b, c) - back;
          while (turn <= 0) turn += Math.PI * 2;
          if (turn < bestTurn) {
            bestTurn = turn;
            next = c;
          }
        }
        if (!next) break;
        a = b;
        b = next;
        if (a === u && b === v) break;
      }
      if (face.length >= 3 && a === u && b === v) out.push({ ids: face, poly: face.map((id) => ({ x: nodes.get(id)!.x, y: nodes.get(id)!.y })) });
    }
  }
  return out;
}

export function findRoomAt(p: Project, pt: Point): Point[] | null {
  let best: Point[] | null = null;
  let bestArea = Infinity;
  for (const { poly } of faces(p)) {
    const area = polygonArea(poly);
    if (area > 1 && area < bestArea && pointInPolygon(pt, poly)) {
      bestArea = area;
      best = poly;
    }
  }
  return best;
}

/** Pole ze znakiem (dodatnie = zgodnie z ruchem wskazówek zegara przy osi y w dół) */
const signedArea = (pts: Point[]) => pts.reduce((s, a, i) => s + a.x * pts[(i + 1) % pts.length].y - pts[(i + 1) % pts.length].x * a.y, 0) / 2;

export interface RoomClear {
  /** Środek pokoju na planie, cm */
  center: Point;
  /** Wymiary w świetle (od lica do lica), cm */
  w: number;
  h: number;
}

/**
 * Pokoje prostokątne (4 narożniki, ściany poziome i pionowe) z wymiarem w świetle – tym, który mierzy
 * się taśmą od ściany do ściany. Plan opisuje ściany po osi; ścianka z płyt zabiera pół swojej grubości
 * z każdej strony osi, a mur rysujemy licem od pokoju, więc go nie odejmujemy.
 * Zwraca tylko pokoje, w których wymiar w świetle różni się od wymiarów po osi.
 */
export function rectRoomsClear(p: Project, thickness: (w: Wall) => number): RoomClear[] {
  const nodes = nodeMap(p);
  const all = faces(p);
  if (!all.length) return [];
  // obrys zewnętrzny ma przeciwny obieg niż pokoje; pokoje = obieg najmniejszych obrysów
  const smallest = all.reduce((m, f) => (polygonArea(f.poly) < polygonArea(m.poly) ? f : m));
  const sign = Math.sign(signedArea(smallest.poly));
  const out: RoomClear[] = [];
  for (const f of all) {
    if (f.poly.length !== 4 || Math.sign(signedArea(f.poly)) !== sign || polygonArea(f.poly) < 1) continue;
    const xs = f.poly.map((q) => q.x);
    const ys = f.poly.map((q) => q.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const tol = 0.5;
    const corner = (q: Point) => (Math.abs(q.x - minX) < tol || Math.abs(q.x - maxX) < tol) && (Math.abs(q.y - minY) < tol || Math.abs(q.y - maxY) < tol);
    if (!f.poly.every(corner)) continue;
    // ile zabiera ściana leżąca na danym boku (największa, gdy bok składa się z kilku ścian)
    const take = (onSide: (a: Point, b: Point) => boolean) =>
      Math.max(
        0,
        ...p.walls
          .filter((w) => {
            const a = nodes.get(w.a);
            const b = nodes.get(w.b);
            return !!a && !!b && onSide(a, b);
          })
          .map((w) => (isNewWall(w) ? thickness(w) / 2 : 0)),
      );
    const v = (x: number) => (a: Point, b: Point) => Math.abs(a.x - x) < tol && Math.abs(b.x - x) < tol && Math.max(a.y, b.y) > minY + tol && Math.min(a.y, b.y) < maxY - tol;
    const h = (y: number) => (a: Point, b: Point) => Math.abs(a.y - y) < tol && Math.abs(b.y - y) < tol && Math.max(a.x, b.x) > minX + tol && Math.min(a.x, b.x) < maxX - tol;
    const dx = take(v(minX)) + take(v(maxX));
    const dy = take(h(minY)) + take(h(maxY));
    if (dx < 0.5 && dy < 0.5) continue;
    out.push({ center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, w: maxX - minX - dx, h: maxY - minY - dy });
  }
  return out;
}
