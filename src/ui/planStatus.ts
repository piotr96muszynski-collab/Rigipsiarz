import type { Tool } from './PlanCanvas';

export type Layer = 'existing' | 'new';

export interface StatusInput {
  tool: Tool;
  layer: Layer;
  /** Zaznaczanie kilku ścian */
  multi: boolean;
  /** Ile ścian jest zaznaczonych w trybie kilku */
  picked: number;
  /** Pusty plan (bez ścian, sufitów i poddaszy) */
  empty: boolean;
  /** Ekran dotykowy (telefon) – „dotknij”, na komputerze „kliknij” */
  touch: boolean;
  /** Czy są ściany (drzwi i okna wstawia się w ścianę) */
  hasWalls: boolean;
}

export interface Status {
  text: string;
  /** Pokazać przycisk „Gotowe” (kończy rysowanie i wraca do wybierania) */
  done: boolean;
}

/**
 * Jedno zdanie nad planem: co teraz robisz i co dotknąć. Zastępuje dawne akapity podpowiedzi,
 * które zasłaniały rysunek. Słowa jak na budowie: ściana z płyt, mur, drzwi i okna.
 */
export function planStatus(s: StatusInput): Status {
  const tap = s.touch ? 'Dotknij' : 'Kliknij';
  const tapLow = s.touch ? 'dotknij' : 'kliknij';
  const drag = s.touch ? 'przeciągnij palcem' : 'przeciągnij myszą';
  if (s.multi)
    return {
      text: s.picked > 1 ? `Zaznaczone ściany: ${s.picked}. ${tap} kolejnej, żeby dodać.` : `${tap} kolejnych ścian, żeby zaznaczyć kilka.`,
      done: true,
    };
  switch (s.tool) {
    case 'select':
      if (s.empty) return { text: s.touch ? 'Pusty plan. Dotknij „Dodaj”, żeby zacząć.' : 'Pusty plan. Wybierz po lewej, co dodać – np. „Pokój z płyt”.', done: false };
      return {
        text: s.touch ? 'Dotknij ściany, żeby ją zmienić. Przytrzymaj, żeby przesunąć.' : 'Kliknij ścianę, żeby ją zmienić. Prawy przycisk – więcej.',
        done: false,
      };
    case 'wall':
      return s.layer === 'existing'
        ? { text: `Mur, który już stoi: obrysuj pokój od środka, narożnik po narożniku.`, done: true }
        : { text: `Ściana z płyt: ${drag} albo ${tapLow} kolejne punkty.`, done: true };
    case 'room':
      return s.layer === 'existing'
        ? { text: `Pokój z murów: ${drag} prostokąt od narożnika do narożnika.`, done: true }
        : { text: `Pokój z płyt: ${drag} prostokąt – powstaną 4 ściany.`, done: true };
    case 'door':
    case 'window': {
      const what = s.tool === 'door' ? 'drzwi' : 'okna';
      if (!s.hasWalls) return { text: `Najpierw narysuj ścianę – ${what} wstawia się w ścianę.`, done: true };
      return { text: `${tap} ściany w miejscu ${what}.`, done: true };
    }
    case 'ceiling':
      return { text: `Sufit: ${tapLow} wnętrze pokoju albo ${drag} prostokąt.`, done: true };
    case 'attic':
      return { text: `Poddasze: ${tapLow} wnętrze pokoju albo ${drag} prostokąt.`, done: true };
  }
}

/** Narzędzia „jednorazowe” na telefonie: po wstawieniu jednego elementu wraca wybieranie */
export const ONE_SHOT: Tool[] = ['room', 'door', 'window', 'ceiling', 'attic'];

/** Odmiana: 1 ściana, 2 ściany, 5 ścian (i analogicznie) */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const d = n % 10;
  const t = n % 100;
  return d >= 2 && d <= 4 && (t < 12 || t > 14) ? few : many;
}

/** Krótki opis zawartości planu: „3 ściany, 1 mur, 1 sufit” */
export function planCounts(c: { walls: number; existing: number; ceilings: number; attics: number }): string {
  const parts: string[] = [];
  if (c.walls) parts.push(`${c.walls} ${plural(c.walls, 'ściana', 'ściany', 'ścian')}`);
  if (c.existing) parts.push(`${c.existing} ${plural(c.existing, 'mur', 'mury', 'murów')}`);
  if (c.ceilings) parts.push(`${c.ceilings} ${plural(c.ceilings, 'sufit', 'sufity', 'sufitów')}`);
  if (c.attics) parts.push(`${c.attics} ${plural(c.attics, 'poddasze', 'poddasza', 'poddaszy')}`);
  return parts.length ? parts.join(', ') : 'Pusty plan';
}
