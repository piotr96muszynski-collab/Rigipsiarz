import { calculateProject } from '../calc/materials';
import { describe, expect, it } from 'vitest';
import { duplicateProject, placedOpenings, quickProject, sampleProject, type QuickInput } from './factory';

describe('duplicateProject', () => {
  it('tworzy niezależną kopię z nowym id i nazwą', () => {
    const p = sampleProject();
    const c = duplicateProject(p, 123);
    expect(c.id).not.toBe(p.id);
    expect(c.name).toBe(`${p.name} (kopia)`);
    expect(c.createdAt).toBe(123);
    expect(c.updatedAt).toBe(123);
    expect(c.walls).toEqual(p.walls);
    c.walls[0].height = 999;
    expect(p.walls[0].height).not.toBe(999);
  });
});

describe('quickProject', () => {
  const base: QuickInput = {
    mode: 'wall',
    length: 420,
    width: 360,
    height: 275,
    wallSystemId: 'W-CW75-1',
    ceilingSystemId: 'S-CD-2P-1',
    withCeiling: false,
    doors: 1,
    windows: 0,
  };

  it('nazwa projektu ma wymiary z przecinkiem', () => {
    expect(quickProject(base).name).toBe('Ściana 4,2 m × 2,75 m');
    expect(quickProject({ ...base, mode: 'room' }).name).toBe('Pomieszczenie 3,6×4,2 m, wys. 2,75 m');
  });

  it('pomieszczenie: wszystkie drzwi i okna trafiają na ściany, także gdy jest ich więcej niż ścian', () => {
    const p = quickProject({ ...base, mode: 'room', length: 600, width: 500, doors: 6, windows: 5 });
    expect(placedOpenings(p)).toEqual({ doors: 6, windows: 5 });
    // drzwi od ściany 1, okna od ściany 2 – przy małej liczbie każda ściana ma najwyżej jeden otwór danego rodzaju
    const one = quickProject({ ...base, mode: 'room', doors: 1, windows: 1 });
    expect(one.walls.map((w) => w.openings.map((o) => o.kind))).toEqual([['door'], ['window'], [], []]);
  });

  it('gdy otwory nie mieszczą się na ścianie, zostaje tyle, ile wejdzie – a nie zero', () => {
    // 3 m ściany: 3 drzwi po 90 cm nie wejdą z odstępami, 2 drzwi tak
    const p = quickProject({ ...base, length: 300, doors: 3, windows: 0 });
    expect(placedOpenings(p)).toEqual({ doors: 2, windows: 0 });
    const w = p.walls[0];
    for (const o of w.openings) {
      expect(o.offset).toBeGreaterThanOrEqual(10);
      expect(o.offset + o.width).toBeLessThanOrEqual(290);
    }
    // ściana krótsza niż drzwi z odstępami – bez otworu
    expect(placedOpenings(quickProject({ ...base, length: 100 }))).toEqual({ doors: 0, windows: 0 });
  });

  it('płyta, rozstaw i wełna z „Nowego wyliczenia” trafiają do ścian i ustawień nowych ścian', () => {
    const p = quickProject({ ...base, wallDefaults: { boardId: 'RF12.5', studSpacing: 40, insulation: false }, doorWidth: 80 });
    const w = p.walls[0];
    expect([w.boardId, w.studSpacing, w.insulation]).toEqual(['RF12.5', 40, false]);
    expect(p.settings.wallDefaults?.boardId).toBe('RF12.5');
    expect(w.openings[0].width).toBe(80);
  });

  it('pokój z wymiarami w świetle: osie ścianek o pół grubości dalej, sufit w świetle', () => {
    const p = quickProject({ ...base, mode: 'room', withCeiling: true, wallThickness: 10, ceilingBoardId: 'RBI12.5', ceilingInsulation: true });
    const xs = p.nodes.map((n) => n.x);
    expect(Math.min(...xs)).toBe(-5);
    expect(Math.max(...xs)).toBe(425);
    const c = p.ceilings[0];
    expect(c.points).toEqual([
      { x: 0, y: 0 },
      { x: 420, y: 0 },
      { x: 420, y: 360 },
      { x: 0, y: 360 },
    ]);
    expect([c.boardId, c.insulation]).toEqual(['RBI12.5', true]);
  });

  it('okładziny pokoju: 4 istniejące mury z okładziną od strony pokoju, drzwi w murze', () => {
    const p = quickProject({ ...base, mode: 'lining', wallSystemId: 'O-CW50-1', wallDefaults: { boardId: 'RBI12.5', insulation: true }, doors: 1, windows: 1 });
    expect(p.name).toBe('Okładziny ścian pokoju 3,6×4,2 m');
    expect(p.walls).toHaveLength(4);
    for (const w of p.walls) {
      expect(w.kind).toBe('existing');
      expect(w.linings).toHaveLength(1);
      expect(w.linings![0]).toMatchObject({ side: 1, systemId: 'O-CW50-1', boardId: 'RBI12.5', insulation: true });
    }
    expect(placedOpenings(p)).toEqual({ doors: 1, windows: 1 });
    expect(p.ceilings).toHaveLength(0);
    // okładziny liczą się od strony pokoju: obwód × wysokość minus drzwi i okno
    expect(calculateProject(p).stats.liningAreaM2).toBeCloseTo(2 * (4.2 + 3.6) * 2.75 - 0.9 * 2.05 - 1.2 * 1.2, 1);
  });
});
