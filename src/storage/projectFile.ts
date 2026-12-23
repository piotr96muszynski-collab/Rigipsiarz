// Zapis projektów do pliku i wczytanie ich na innym urządzeniu (bez serwera).
// Jeden format na dwa przypadki:
// - „projekt” – jeden projekt (do przeniesienia z budowy na komputer, wysłania koledze),
// - „kopia” – wszystkie projekty + systemy własne + ceny (zmiana telefonu, czyszczenie przeglądarki).
// Moduł jest czysty (bez DOM i IndexedDB), żeby dało się go testować.

import type { CustomCatalog } from '../catalog/rigips';
import type { PriceBook } from '../model/prices';
import type { Project } from '../model/types';
import { uid } from '../model/factory';

export const PROJECT_FILE_FORMAT = 'rigipsiarz';
export const PROJECT_FILE_VERSION = 1;
/** Rozszerzenie pliku jednego projektu */
export const PROJECT_FILE_EXT = '.rigipsiarz.json';

export type ProjectFileKind = 'projekt' | 'kopia';

export interface ProjectFile {
  format: typeof PROJECT_FILE_FORMAT;
  version: number;
  kind: ProjectFileKind;
  /** Wersja aplikacji, która zapisała plik (informacyjnie) */
  app?: string;
  /** Czas zapisu (ms od 1970) */
  savedAt: number;
  projects: Project[];
  /** Systemy własne użyte w projektach (w kopii – wszystkie) */
  customSystems: CustomCatalog;
  /** Ceny wpisane ręcznie – tylko w kopii */
  prices?: PriceBook;
}

/** Zbiera wszystkie `systemId` z projektu (ściany, okładziny, sufity, poddasza – na każdym poziomie zagnieżdżenia) */
export function usedSystemIds(p: Project): Set<string> {
  const ids = new Set<string>();
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        if (k === 'systemId' && typeof x === 'string') ids.add(x);
        else walk(x);
      }
  };
  walk(p);
  return ids;
}

/** Plik z jednym projektem – z systemami własnymi, których ten projekt używa */
export function projectFile(p: Project, custom: CustomCatalog, opts: { app?: string; now?: number } = {}): ProjectFile {
  const used = usedSystemIds(p);
  return {
    format: PROJECT_FILE_FORMAT,
    version: PROJECT_FILE_VERSION,
    kind: 'projekt',
    app: opts.app,
    savedAt: opts.now ?? Date.now(),
    projects: [p],
    customSystems: {
      walls: custom.walls.filter((s) => used.has(s.id)),
      ceilings: custom.ceilings.filter((s) => used.has(s.id)),
    },
  };
}

/** Kopia wszystkiego: projekty, wszystkie systemy własne i ceny */
export function backupFile(
  projects: Project[],
  custom: CustomCatalog,
  prices: PriceBook,
  opts: { app?: string; now?: number } = {},
): ProjectFile {
  return {
    format: PROJECT_FILE_FORMAT,
    version: PROJECT_FILE_VERSION,
    kind: 'kopia',
    app: opts.app,
    savedAt: opts.now ?? Date.now(),
    projects,
    customSystems: { walls: custom.walls, ceilings: custom.ceilings },
    prices,
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Nazwa pliku bez znaków, których nie lubią Windows, Android i iOS.
 * Polskie litery zamieniamy na łacińskie – część przeglądarek zamiast nazwy z „ł” czy „–” zapisuje plik jako „download” bez rozszerzenia.
 */
export function safeName(name: string): string {
  const s = name
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/[\u2013\u2014]/g, '-')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 ._()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 60)
    .trim();
  return s || 'Projekt';
}

/** „Łazienka 2026-12-23.rigipsiarz.json” albo „Rigipsiarz kopia 2026-12-23.rigipsiarz.json” */
export function projectFileName(file: ProjectFile): string {
  const day = isoDay(file.savedAt);
  const base = file.kind === 'kopia' ? 'Rigipsiarz kopia' : safeName(file.projects[0]?.name ?? 'Projekt');
  return `${base} ${day}${PROJECT_FILE_EXT}`;
}

export const serializeProjectFile = (file: ProjectFile) => JSON.stringify(file);

/** Czy tekst wygląda na plik Rigipsiarza (a nie np. pomiar z PomierzTu) */
export function isProjectFileText(text: string): boolean {
  try {
    const d = JSON.parse(text) as { format?: unknown };
    return d?.format === PROJECT_FILE_FORMAT;
  } catch {
    return false;
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Sprawdza i uzupełnia projekt z pliku; zwraca null, gdy to nie jest projekt */
export function normalizeProject(raw: unknown): Project | null {
  if (!isObj(raw)) return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (!Array.isArray(raw.walls) || !Array.isArray(raw.nodes)) return null;
  const now = Date.now();
  const p = structuredClone(raw) as unknown as Project;
  p.name = typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'Projekt z pliku';
  p.createdAt = typeof raw.createdAt === 'number' ? raw.createdAt : now;
  p.updatedAt = typeof raw.updatedAt === 'number' ? raw.updatedAt : p.createdAt;
  if (!Array.isArray(p.ceilings)) p.ceilings = [];
  if (p.attics !== undefined && !Array.isArray(p.attics)) delete p.attics;
  if (!isObj(p.settings)) return null;
  if (!isObj(p.bought)) p.bought = {};
  return p;
}

/** Czyta plik Rigipsiarza; przy błędzie rzuca Error z komunikatem dla użytkownika */
export function parseProjectFile(text: string): ProjectFile {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    throw new Error('Tego pliku nie da się odczytać. Wybierz plik zapisany w Rigipsiarzu (…rigipsiarz.json).');
  }
  if (!isObj(d) || d.format !== PROJECT_FILE_FORMAT) throw new Error('To nie jest plik projektu Rigipsiarza.');
  if (typeof d.version !== 'number' || d.version > PROJECT_FILE_VERSION)
    throw new Error('Plik zapisała nowsza wersja Rigipsiarza. Zaktualizuj aplikację (odśwież stronę) i spróbuj ponownie.');
  if (!Array.isArray(d.projects)) throw new Error('Plik jest uszkodzony – brak listy projektów.');
  const projects = d.projects.map(normalizeProject);
  if (projects.some((p) => p === null)) throw new Error('Plik jest uszkodzony – któryś projekt jest niekompletny.');
  const cs = isObj(d.customSystems) ? d.customSystems : {};
  const prices = isObj(d.prices)
    ? Object.fromEntries(Object.entries(d.prices).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])))
    : undefined;
  return {
    format: PROJECT_FILE_FORMAT,
    version: d.version,
    kind: d.kind === 'kopia' ? 'kopia' : 'projekt',
    app: typeof d.app === 'string' ? d.app : undefined,
    savedAt: typeof d.savedAt === 'number' ? d.savedAt : Date.now(),
    projects: projects as Project[],
    customSystems: {
      walls: Array.isArray(cs.walls) ? (cs.walls as CustomCatalog['walls']) : [],
      ceilings: Array.isArray(cs.ceilings) ? (cs.ceilings as CustomCatalog['ceilings']) : [],
    },
    prices,
  };
}

/**
 * Co zrobić z projektem z pliku względem tego urządzenia:
 * - new – nie ma go tutaj,
 * - same – jest identyczny (ten sam czas zmiany),
 * - fileNewer – w pliku jest nowsza wersja,
 * - localNewer – tutaj jest nowsza wersja.
 */
export type ImportStatus = 'new' | 'same' | 'fileNewer' | 'localNewer';

export function importStatus(p: Project, local: Project[]): ImportStatus {
  const here = local.find((l) => l.id === p.id);
  if (!here) return 'new';
  if (here.updatedAt === p.updatedAt) return 'same';
  return p.updatedAt > here.updatedAt ? 'fileNewer' : 'localNewer';
}

export interface BackupPlan {
  /** Projekty do zapisania (nowe i nowsze niż na urządzeniu) */
  save: Project[];
  added: number;
  updated: number;
  /** Pominięte, bo tu są takie same albo nowsze */
  skipped: number;
}

/** Kopia: dodaje brakujące, podmienia starsze, nie rusza nowszych na urządzeniu */
export function planBackupRestore(file: ProjectFile, local: Project[]): BackupPlan {
  const plan: BackupPlan = { save: [], added: 0, updated: 0, skipped: 0 };
  for (const p of file.projects) {
    const st = importStatus(p, local);
    if (st === 'new') {
      plan.save.push(p);
      plan.added++;
    } else if (st === 'fileNewer') {
      plan.save.push(p);
      plan.updated++;
    } else plan.skipped++;
  }
  return plan;
}

/** Kopia projektu z pliku obok istniejącego: nowe id i dopisek w nazwie */
export function asImportedCopy(p: Project, now = Date.now()): Project {
  return { ...structuredClone(p), id: uid(), name: `${p.name} (z pliku)`, autoName: false, createdAt: now, updatedAt: now };
}

/** Dokłada systemy własne z pliku, których tu brakuje (po id); istniejących nie zmienia */
export function mergeCustomSystems(local: CustomCatalog, incoming: CustomCatalog): { catalog: CustomCatalog; added: number } {
  const wallIds = new Set(local.walls.map((s) => s.id));
  const ceilIds = new Set(local.ceilings.map((s) => s.id));
  const walls = incoming.walls.filter((s) => s && typeof s.id === 'string' && !wallIds.has(s.id));
  const ceilings = incoming.ceilings.filter((s) => s && typeof s.id === 'string' && !ceilIds.has(s.id));
  return {
    catalog: { walls: [...local.walls, ...walls], ceilings: [...local.ceilings, ...ceilings] },
    added: walls.length + ceilings.length,
  };
}

/** Ceny z pliku uzupełniają tylko te, których tu nie wpisano */
export function mergePrices(local: PriceBook, incoming: PriceBook | undefined): PriceBook {
  return { ...(incoming ?? {}), ...local };
}
