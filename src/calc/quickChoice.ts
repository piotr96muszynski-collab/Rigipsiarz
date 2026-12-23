// Wybór w „Nowym wyliczeniu” prostymi słowami: rodzaj ściany (działowa, cienka, okładzina przy murze),
// rodzaj płyty (zwykła, do łazienki, ogniowa) i producent, na którego materiałach pracuje użytkownik.
// Konkretny system i jego odmianę wybiera dobór po wymaganiach (recommend.ts) – wyłącznie z kart producentów.

import { allCeilingSystems, allWallSystems, boardById, type CeilingSystem, type Maker, type WallFrame, type WallSystem } from '../catalog/rigips';
import { recommendCeilings, recommendWalls, type CeilingPick, type FireNeed, type Room, type WallPick, type WallPurpose } from './recommend';

/** Producent materiałów; 'any' = „nie wiem” – pokazujemy systemy Rigips (najczęstsze w sklepach) */
export type MakerPref = Exclude<Maker, 'atlas'> | 'any';
export const MAKER_PREFS: { id: MakerPref; label: string }[] = [
  { id: 'rigips', label: 'Rigips' },
  { id: 'knauf', label: 'Knauf' },
  { id: 'norgips', label: 'Norgips' },
  { id: 'siniat', label: 'Siniat (Nida)' },
  { id: 'any', label: 'Nie wiem' },
];
export const isMakerPref = (v: unknown): v is MakerPref => MAKER_PREFS.some((m) => m.id === v);
export const makerOfPref = (m: MakerPref): Maker => (m === 'any' ? 'rigips' : m);

/** Rodzaj płyty jak na budowie: szara, zielona, różowa */
export type BoardKind = 'plain' | 'humid' | 'fire';
export const BOARD_KINDS: { id: BoardKind; code: string; label: string; color: string; room: Room; fire: FireNeed }[] = [
  { id: 'plain', code: 'GKB', label: 'Zwykła', color: '#d3d6d4', room: 'dry', fire: 0 },
  { id: 'humid', code: 'GKBI', label: 'Do łazienki', color: '#7fc29a', room: 'humid', fire: 0 },
  { id: 'fire', code: 'GKF', label: 'Ogniowa', color: '#eba3ab', room: 'dry', fire: 30 },
];
const boardKind = (k: BoardKind) => BOARD_KINDS.find((b) => b.id === k)!;

export type WallKind = 'partition' | 'thin' | 'lining' | 'cd' | 'glued';
export const WALL_KINDS: { id: WallKind; label: string; use: string; purpose: WallPurpose; frames: WallFrame[]; profile?: 50 | 75 }[] = [
  { id: 'partition', label: 'Ścianka działowa', use: 'między pokojami', purpose: 'partition', frames: ['single'], profile: 75 },
  { id: 'thin', label: 'Ścianka działowa cienka', use: 'gdy szkoda miejsca, np. garderoba', purpose: 'partition', frames: ['single'], profile: 50 },
  { id: 'lining', label: 'Okładzina przy murze', use: 'na krzywy mur, schowasz rury i kable', purpose: 'lining', frames: ['single'], profile: 50 },
  { id: 'cd', label: 'Okładzina przykręcana do muru', use: 'profile CD na uchwytach, mało miejsca', purpose: 'lining', frames: ['cd-lining'] },
  { id: 'glued', label: 'Płyta na klej', use: 'prosty, suchy mur, najmniej miejsca', purpose: 'lining', frames: ['glued'] },
];

/** Systemy „zwykłe”: bez osłon RTG, profili UA/UU, akustycznych, łączników LS i systemów własnych */
const plainWall = (s: WallSystem) => !s.custom && !s.sideB?.length && !s.studKind && !s.akuStuds && !s.ls && !s.innerBoard;

const specialBoard = (boardId: string) => {
  const b = boardById(boardId);
  return b.kind === 'cement' || !!b.screws || !!b.leadMm;
};

/**
 * System dla prostego wyboru. Najpierw dokładnie to, co obiecuje opis (np. CW 75, jedna warstwa płyt),
 * a gdy ściana jest za wysoka albo producent nie ma takiej odmiany – najbliższy zamiennik tego samego rodzaju
 * (inny profil, dwie warstwy). Brak wyniku = producent nie ma takiego systemu.
 */
export function quickWallPick(kind: WallKind, board: BoardKind, maker: MakerPref, heightCm: number, systems: WallSystem[] = allWallSystems()): WallPick | undefined {
  const k = WALL_KINDS.find((w) => w.id === kind)!;
  const b = boardKind(board);
  const list = systems.filter((s) => plainWall(s) && k.frames.includes(s.frame));
  const base = { purpose: k.purpose, heightCm, room: b.room, fire: b.fire, acoustic: 'any' as const, maker: makerOfPref(maker) };
  const tries = [{ profile: k.profile, layers: 1 as const }, { layers: 1 as const }, { profile: k.profile }, {}];
  // Najpierw zwykłe płyty gipsowe. Płyta cementowa albo specjalna (inne wkręty, np. Glasroc X Ocean) to inna
  // technologia i cena – bierzemy ją dopiero wtedy, gdy producent nie ma dla tej ściany nic na zwykłej płycie.
  for (const special of [false, true])
    for (const t of tries) {
      const picks = recommendWalls({ ...base, ...t }, list).filter((p) => special || !specialBoard(p.boardId));
      // ścianka „cienka” nie może wyjść grubsza od zwykłej
      const ok = kind === 'thin' ? picks.filter((p) => p.system.profile <= 50) : picks;
      if (ok[0]) return ok[0];
    }
  return undefined;
}

/** Grubość gotowej ściany (albo okładziny razem z odstępem od muru) w cm, zaokrąglona do 0,5 cm */
export const thicknessCm = (p: WallPick) => Math.round(p.thickness / 5) / 2;

export type CeilingKind = 'suspended' | 'direct';
export const CEILING_KINDS: { id: CeilingKind; label: string; hint: string }[] = [
  { id: 'suspended', label: 'Podwieszany', hint: 'na wieszakach, można go obniżyć' },
  { id: 'direct', label: 'Przy stropie', hint: 'profile przykręcone tuż pod stropem' },
];

export function quickCeilingPick(kind: CeilingKind, board: BoardKind, maker: MakerPref, systems: CeilingSystem[] = allCeilingSystems()): CeilingPick | undefined {
  const b = boardKind(board);
  return recommendCeilings({ mount: kind, room: b.room, fire: b.fire, maker: makerOfPref(maker) }, systems.filter((s) => !s.custom))[0];
}
