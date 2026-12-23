import { describe, expect, it } from 'vitest';
import { calculateProject, ceilingConsumption, ceilingGrid, cutPieces, profileName, wallConsumption, unitLabel, wallRequirement } from './materials';
import { CEILING_SYSTEMS, WALL_SYSTEMS } from '../catalog/rigips';
import { createCeiling, createOpening, createProject, createWall, uid } from '../model/factory';
import { analyzeJunctions } from '../geometry/geometry';
import type { Project } from '../model/types';

function straightWall(lengthCm: number, heightCm = 260): Project {
  const p = createProject();
  p.nodes = [
    { id: uid(), x: 0, y: 0 },
    { id: uid(), x: lengthCm, y: 0 },
  ];
  p.walls = [createWall(p, p.nodes[0].id, p.nodes[1].id, { height: heightCm, systemId: 'W-CW75-1', boardId: 'RB12.5' })];
  return p;
}

const line = (p: Project, keyPart: string) => calculateProject(p).total.filter((l) => l.key.includes(keyPart));

describe('rozkrój profili', () => {
  it('łączy krótkie elementy w jedną sztukę', () => {
    const r = cutPieces([1, 1, 0.9], [3]);
    expect(r.bars).toHaveLength(1);
  });
  it('dzieli elementy dłuższe niż profil', () => {
    const r = cutPieces([9], [4]);
    expect(r.bars).toHaveLength(3);
  });
  it('dobiera najkrótszy pasujący profil dla długich elementów', () => {
    // krótkie docinki idą z długości, którą i tak kupujemy (6 × 2,75 m), a nie z jednej sztuki 3,0 m
    const mixed = cutPieces([2.75, 2.75, 2.75, 2.75, 2.75, 2.75, 0.7, 0.7], [3, 2.6, 2.75, 3.5, 4]);
    expect(mixed.bars.map((b) => b.stock)).toEqual([2.75, 2.75, 2.75, 2.75, 2.75, 2.75, 2.75]);
    // same krótkie elementy – z najkrótszej sztuki, w której się mieszczą (mniej odpadu)
    expect(cutPieces([0.7, 0.7], [3, 2.6, 2.75, 3.5, 4]).bars.map((b) => b.stock)).toEqual([2.6]);
    const r = cutPieces([2.55], [3, 2.6, 2.75, 3.5, 4]);
    expect(r.bars[0].stock).toBe(2.6);
  });
});

describe('rozkrój Auto – najmniej odpadu', () => {
  it('UW 8,7 m: 3 × 3,0 m zamiast 3 × 4,0 m', () => {
    const r = cutPieces([8.7], [4, 3]);
    expect(r.bars.map((b) => b.stock)).toEqual([3, 3, 3]);
    expect(r.joins).toBe(2);
  });
  it('dwa razy 8,7 m: 6 × 3,0 m (18 m) zamiast 5 × 4,0 m (20 m)', () => {
    const r = cutPieces([8.7, 8.7], [4, 3]);
    expect(r.bars.reduce((a, b) => a + b.stock, 0)).toBeCloseTo(18);
  });
  it('8 m: dwie sztuki 4,0 m', () => {
    // 8 m: 2 × 4,0 m (8 m, 1 styk) zamiast 3 × 3,0 m (9 m, 2 styki)
    const r = cutPieces([8], [4, 3]);
    expect(r.bars.map((b) => b.stock)).toEqual([4, 4]);
    expect(r.joins).toBe(1);
  });
  it('CD: przedłużenia zawsze z najdłuższego profilu (łączniki na rysunkach i w 3D)', () => {
    const r = cutPieces([8.7], [4, 3], 0, { fixedJoins: true });
    expect(r.bars.filter((b) => b.pieces.length === 1 && b.pieces[0] === 4)).toHaveLength(2);
    expect(r.joins).toBe(2);
  });
  it('słupki CW łączone na zakład: jedna, najdłuższa długość, a nie dwie krótsze z zakładem w połowie wysokości', () => {
    // ściana 5 × 4,5 m: 10 słupków po 4,5 m, zakład 75 cm
    const r = cutPieces(Array(10).fill(4.5), [3, 2.6, 2.75, 3.5, 4], 0.75);
    expect(new Set(r.bars.map((b) => b.stock))).toEqual(new Set([4]));
    expect(r.bars).toHaveLength(14);
    expect(r.joins).toBe(10);
  });
  it('krótkie elementy nie idą z jednej sztuki dłuższej niż 4 m (dwa słupki UA przy drzwiach)', () => {
    const ua = [3, 2.6, 3.5, 4, 4.5, 5, 5.5, 6, 6.4, 6.8];
    expect(cutPieces([2.75, 2.75], ua).bars.map((b) => b.stock)).toEqual([3, 3]);
    // słupek wyższy niż 4 m dalej dostaje sztukę na swoją długość
    expect(cutPieces([4.5, 4.5], ua).bars.map((b) => b.stock)).toEqual([4.5, 4.5]);
  });
  it('jedna długość z ustawienia – bez zmian', () => {
    expect(cutPieces([8.7], [4]).bars.map((b) => b.stock)).toEqual([4, 4, 4]);
  });
  it('wszystkie elementy się mieszczą – w każdej sztuce', () => {
    const pieces = [8.7, 5.2, 2.75, 2.75, 1.2, 0.6, 0.6, 3.9];
    const r = cutPieces(pieces, [3, 2.6, 2.75, 3.5, 4], 0.75);
    for (const b of r.bars) expect(b.pieces.reduce((a, x) => a + x, 0)).toBeLessThanOrEqual(b.stock + 1e-9);
  });
});

describe('Auto – jedna długość na profil', () => {
  const lens = (r: { bars: { stock: number }[] }) => [...new Set(r.bars.map((b) => b.stock))];
  it('sufit 4 × 3 m: CD tylko 4,0 m zamiast 7 × 3,0 + 3 × 4,0 m', () => {
    const p = createProject();
    p.ceilings = [createCeiling(p, [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }])];
    const lines = calculateProject(p).total.filter((l) => l.group === 'Profile');
    expect(lines.filter((l) => l.pid === 'CD60')).toHaveLength(1);
    expect(lines.filter((l) => l.pid === 'UD30')).toHaveLength(1);
  });
  it('mała oszczędność – jedna długość', () => {
    // 2 × 2,9 + 2 × 3,9: mieszane 2 × 3,0 + 2 × 4,0 = 14 m, same 4,0 m = 16 m (+14%) → 4 × 4,0 m
    expect(lens(cutPieces([2.9, 2.9, 3.9, 3.9], [4, 3], 0, { fixedJoins: true }))).toEqual([4]);
  });
  it('wyraźnie większy odpad – dwie długości zostają', () => {
    // 8 × 2,9 + 1 × 3,9: mieszane 8 × 3,0 + 4,0 = 28 m, same 4,0 m = 36 m (+29%)
    const r = cutPieces([2.9, 2.9, 2.9, 2.9, 2.9, 2.9, 2.9, 2.9, 3.9], [4, 3], 0, { fixedJoins: true });
    expect(lens(r).sort()).toEqual([3, 4]);
  });
});

describe('nazwy profili wg producenta systemu', () => {
  const totalFor = (systemId: string, boardId: string) => {
    const p = straightWall(400);
    p.walls[0].systemId = systemId;
    p.walls[0].boardId = boardId;
    return calculateProject(p).total.filter((l) => l.group === 'Profile').map((l) => l.name);
  };
  it('Rigips – „Profil Rigips CW 75”', () => {
    expect(totalFor('W-CW75-1', 'RB12.5').some((n) => n.startsWith('Profil Rigips CW 75'))).toBe(true);
  });
  it.each([
    ['KN-W111-CW50', 'KN-A13', 'Knauf'],
    ['NG-SD-CW50-1', 'NG-GKB12.5', 'Norgips'],
    ['SN-W-A50-1', 'SN-EXP12.5', 'Siniat'],
  ])('%s – profile z marką %s, bez „Rigips”', (sys, board, brand) => {
    const names = totalFor(sys, board);
    expect(names.length).toBeGreaterThan(0);
    for (const n of names) expect(n).not.toContain('Rigips');
    expect(names.some((n) => n.startsWith(`Profil ${brand} CW`))).toBe(true);
    expect(names.some((n) => n.startsWith(`Profil ${brand} UW`))).toBe(true);
  });
  it('zużycie na m² w katalogu – profile i wkręty bez „Rigips” u innych producentów', () => {
    for (const s of WALL_SYSTEMS.filter((x) => x.maker && x.maker !== 'rigips' && x.maker !== 'atlas'))
      for (const l of wallConsumption(s)) expect(l.name, s.id).not.toMatch(/Rigips/);
    for (const s of CEILING_SYSTEMS.filter((x) => x.maker && x.maker !== 'rigips' && x.maker !== 'atlas'))
      for (const l of ceilingConsumption(s)) expect(l.name, s.id).not.toMatch(/Rigips/);
    const kn = CEILING_SYSTEMS.find((x) => x.maker === 'knauf' && !x.attic)!;
    expect(ceilingConsumption(kn).some((l) => l.name === 'Profil Knauf CD 60')).toBe(true);
  });
  it('kilku producentów – nazwa bez marki', () => {
    expect(profileName('Profil Rigips CW 75', new Set(['rigips', 'knauf']))).toBe('Profil CW 75');
    expect(profileName('Profil Rigips CD 60', new Set(['atlas']))).toBe('Profil CD 60');
    expect(profileName('Profil usztywniający UA 50', new Set(['knauf']))).toBe('Profil usztywniający UA 50');
  });
});

describe('ściana działowa', () => {
  it('ściana 3 m: słupki co 60 cm + końcowy', () => {
    const p = straightWall(300);
    const j = analyzeJunctions(p).get(p.walls[0].id)!;
    const { info } = wallRequirement(p, p.walls[0], j);
    expect(info.studPositions).toHaveLength(6); // 0, .6, 1.2, 1.8, 2.4, 3.0
    expect(info.netAreaM2).toBeCloseTo(7.8);
  });

  it('liczy płyty z obu stron z naddatkiem', () => {
    const p = straightWall(300);
    p.settings.waste = 10;
    const boards = line(p, 'board-');
    // 2 strony × 7,8 m² × 1,1 / (1,2 × 2,6) = 5,5 → 6
    expect(boards[0].qty).toBe(6);
  });

  it('bez naddatku', () => {
    const p = straightWall(300);
    p.settings.waste = 0;
    expect(line(p, 'board-')[0].qty).toBe(5);
  });

  it('drzwi przerywają UW przy posadzce i dodają ościeża UA', () => {
    const p = straightWall(400);
    p.walls[0].openings.push(createOpening('door', 100));
    const { req } = wallRequirement(p, p.walls[0], analyzeJunctions(p).get(p.walls[0].id)!);
    const uw = req.pieces['UW75'];
    // strop 4,0 + posadzka 1,0 + 2,1 + nadproże 1,2
    expect(uw.reduce((a, b) => a + b, 0)).toBeCloseTo(4 + 1 + 2.1 + 1.2);
    expect(req.pieces['UA75']).toHaveLength(2);
    expect(req.counts['KATUA']).toBe(4);
  });

  it('okno daje krótkie słupki nad i pod otworem', () => {
    const p = straightWall(400);
    p.walls[0].openings.push(createOpening('window', 100, { width: 120, height: 120, sill: 90 }));
    const { req } = wallRequirement(p, p.walls[0], analyzeJunctions(p).get(p.walls[0].id)!);
    const short = req.pieces['CW75'].filter((x) => x < 2.5);
    // słupki w x = 1,2 i 1,8 w świetle okna: po 0,5 m nad i 0,9 m pod
    expect(short.map((x) => Math.round(x * 100)).sort()).toEqual([50, 50, 90, 90]);
  });
});

describe('połączenia ścian', () => {
  it('narożnik L dodaje jeden słupek i jeden narożnik ochronny', () => {
    const p = createProject();
    p.nodes = [
      { id: 'n1', x: 0, y: 0 },
      { id: 'n2', x: 300, y: 0 },
      { id: 'n3', x: 300, y: 300 },
    ];
    p.walls = [createWall(p, 'n1', 'n2', { id: 'a' }), createWall(p, 'n2', 'n3', { id: 'b' })];
    const j = analyzeJunctions(p);
    expect(j.get('a')!.endB).toBe('corner');
    expect(j.get('b')!.endA).toBe('corner');
    expect(j.get('a')!.extraStuds + j.get('b')!.extraStuds).toBe(1);
    expect(j.get('a')!.externalEdges + j.get('b')!.externalEdges).toBe(1);
  });

  it('trójnik: koniec ściany na środku innej', () => {
    const p = createProject();
    p.nodes = [
      { id: 'n1', x: 0, y: 0 },
      { id: 'n2', x: 400, y: 0 },
      { id: 'n3', x: 200, y: 0 },
      { id: 'n4', x: 200, y: 300 },
    ];
    p.walls = [createWall(p, 'n1', 'n2', { id: 'a' }), createWall(p, 'n3', 'n4', { id: 'b' })];
    const j = analyzeJunctions(p);
    expect(j.get('b')!.endA).toBe('tee-abut');
    expect(j.get('a')!.extraStuds).toBe(1);
  });

  it('płyty liczone na długość z modelu styków: narożnik L bez zmian, w trójniku krótsze o grubość ściany ciągłej', () => {
    const boardM2 = (p: Project, id: string) =>
      Object.values(calculateProject(p).walls.get(id)!.req.boardArea).reduce((a, b) => a + b, 0);
    const L = createProject();
    L.nodes = [
      { id: 'n1', x: 0, y: 0 },
      { id: 'n2', x: 300, y: 0 },
      { id: 'n3', x: 300, y: 300 },
    ];
    L.walls = [
      createWall(L, 'n1', 'n2', { id: 'a', systemId: 'W-CW75-1', boardId: 'RB12.5', height: 260 }),
      createWall(L, 'n2', 'n3', { id: 'b', systemId: 'W-CW75-1', boardId: 'RB12.5', height: 260 }),
    ];
    // ściana ciągła: +5 cm na zewnątrz, −5 cm od wewnątrz; dochodząca: +3,75 i −3,75 cm
    expect(boardM2(L, 'a')).toBeCloseTo(2 * 3 * 2.6, 6);
    expect(boardM2(L, 'b')).toBeCloseTo(2 * 3 * 2.6, 6);

    const T = createProject();
    T.nodes = [
      { id: 'n1', x: 0, y: 0 },
      { id: 'n2', x: 400, y: 0 },
      { id: 'n3', x: 200, y: 0 },
      { id: 'n4', x: 200, y: 300 },
    ];
    T.walls = [
      createWall(T, 'n1', 'n2', { id: 'a', systemId: 'W-CW75-1', boardId: 'RB12.5', height: 260 }),
      createWall(T, 'n3', 'n4', { id: 'b', systemId: 'W-CW75-1', boardId: 'RB12.5', height: 260 }),
    ];
    // ściana dochodząca zaczyna się na licu płyt ściany ciągłej (37,5 + 12,5 mm od osi)
    expect(boardM2(T, 'b')).toBeCloseTo(2 * (3 - 0.05) * 2.6, 6);
    expect(boardM2(T, 'a')).toBeCloseTo(2 * 4 * 2.6, 6);
  });

  it('wolny koniec ściany działowej – dwie krawędzie z narożnikiem', () => {
    const p = straightWall(300);
    p.walls[0].endB = 'free';
    expect(analyzeJunctions(p).get(p.walls[0].id)!.externalEdges).toBe(2);
  });
});

describe('sufit podwieszany CD 60', () => {
  it('pokój 4×3 m: profile nośne co 100 cm, montażowe co 50 cm', () => {
    const p = createProject();
    const c = createCeiling(p, [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 300 },
      { x: 0, y: 300 },
    ]);
    const grid = ceilingGrid(c);
    expect(grid.filter((g) => g.level === 'main')).toHaveLength(3); // y = 40, 140, 240
    expect(grid.filter((g) => g.level === 'secondary')).toHaveLength(7); // x = 50..350
    p.ceilings = [c];
    const calc = calculateProject(p);
    expect(calc.stats.ceilingAreaM2).toBeCloseTo(12);
    const krz = calc.total.find((l) => l.key === 'LACZNIK_KRZ')!;
    expect(krz.qty).toBe(21);
    const hangers = calc.total.find((l) => l.key === 'WIESZAK_NONIUSZ')!;
    expect(hangers.qty).toBe(15); // 3 linie × ceil(4/0,9)=5
  });

  it('sufit w kształcie L liczy pole wielokąta', () => {
    const p = createProject();
    p.ceilings = [
      createCeiling(p, [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
        { x: 400, y: 200 },
        { x: 200, y: 200 },
        { x: 200, y: 400 },
        { x: 0, y: 400 },
      ]),
    ];
    expect(calculateProject(p).stats.ceilingAreaM2).toBeCloseTo(12);
  });
});

import { findRoomAt } from '../geometry/rooms';
describe('wykrywanie pomieszczenia', () => {
  it('znajduje obrys z czterech ścian', () => {
    const p = createProject();
    p.nodes = [
      { id: 'n1', x: 0, y: 0 },
      { id: 'n2', x: 300, y: 0 },
      { id: 'n3', x: 300, y: 200 },
      { id: 'n4', x: 0, y: 200 },
    ];
    p.walls = [
      createWall(p, 'n1', 'n2'),
      createWall(p, 'n2', 'n3'),
      createWall(p, 'n3', 'n4'),
      createWall(p, 'n4', 'n1'),
    ];
    const room = findRoomAt(p, { x: 100, y: 100 });
    expect(room).toHaveLength(4);
    expect(findRoomAt(p, { x: 500, y: 100 })).toBeNull();
  });
});

describe('narożnik ścian różnej grubości', () => {
  it('UW na długość rusztu z modelu styków (CW 100 ciągła + CW 50 dochodząca)', () => {
    const p = createProject();
    p.nodes = [
      { id: 'n0', x: 0, y: 0 },
      { id: 'n1', x: 300, y: 0 },
      { id: 'n2', x: 0, y: 250 },
    ];
    p.walls = [
      { ...createWall(p, 'n0', 'n1', { systemId: 'W-CW100-1', boardId: 'RB12.5' }), id: 'a' },
      { ...createWall(p, 'n0', 'n2', { systemId: 'W-CW50-1', boardId: 'RB12.5' }), id: 'b' },
    ];
    const j = analyzeJunctions(p);
    const uw100 = wallRequirement(p, p.walls[0], j.get('a')!).req.pieces['UW100'];
    const uw50 = wallRequirement(p, p.walls[1], j.get('b')!).req.pieces['UW50'];
    // ciągła do zewnętrznego lica rusztu CW 50 (+2,5 cm), dochodząca do lica rusztu CW 100 (−5 cm)
    expect(uw100.reduce((a, b) => a + b, 0)).toBeCloseTo(2 * 3.025, 6);
    expect(uw50.reduce((a, b) => a + b, 0)).toBeCloseTo(2 * 2.45, 6);
  });
});

describe('unitLabel', () => {
  it('odmienia worek i rolkę przez liczbę, skróty zostawia', () => {
    expect([1, 2, 4, 5, 12, 22, 25].map((n) => unitLabel(n, 'worek'))).toEqual(['worek', 'worki', 'worki', 'worków', 'worków', 'worki', 'worków']);
    expect([1, 3, 5, 14, 23].map((n) => unitLabel(n, 'rolka'))).toEqual(['rolka', 'rolki', 'rolek', 'rolek', 'rolki']);
    expect(unitLabel(7, 'opak.')).toBe('opak.');
    expect(unitLabel(3, 'szt.')).toBe('szt.');
  });
});
