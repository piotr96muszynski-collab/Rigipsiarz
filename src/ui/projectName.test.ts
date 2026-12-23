import { describe, expect, it } from 'vitest';
import { createCeiling, createProject, duplicateProject, quickAtticProject, quickProject, createAttic } from '../model/factory';
import { setWallLength } from '../model/ops';
import { wallThickness } from './wallStyle';
import { autoName, isAutoName, refreshAutoName } from './projectName';

const base = { height: 260, doors: 0, windows: 0, withCeiling: false, wallSystemId: 'W-CW75-1', ceilingSystemId: 'S-CD-2P-1' } as const;

describe('nazwa projektu za wymiarami', () => {
  it('szybka ściana: po zmianie długości na planie nazwa się zmienia', () => {
    const p = quickProject({ ...base, mode: 'wall', length: 420, width: 0 });
    expect(p.name).toBe('Ściana 4,2 × 2,6');
    expect(autoName(p)).toBe(p.name);
    setWallLength(p, p.walls[0], 500);
    expect(refreshAutoName(p).name).toBe('Ściana 5 × 2,6');
    p.walls[0].height = 275;
    expect(refreshAutoName(p).name).toBe('Ściana 5 × 2,75');
  });

  it('szybki pokój: nazwa po wymiarach w świetle zgadza się z kreatorem', () => {
    const t = wallThickness(quickProject({ ...base, mode: 'room', length: 360, width: 420 }).walls[0]);
    const p = quickProject({ ...base, mode: 'room', length: 360, width: 420, wallThickness: t });
    expect(p.name).toBe('Pokój 3,6 × 4,2');
    expect(refreshAutoName(p).name).toBe('Pokój 3,6 × 4,2');
  });

  it('okładziny i sufit', () => {
    const l = quickProject({ ...base, mode: 'lining', length: 300, width: 400 });
    expect(refreshAutoName(l).name).toBe('Okładziny 3 × 4');
    const c = quickProject({ ...base, mode: 'ceiling', length: 350, width: 280 });
    expect(refreshAutoName(c).name).toBe('Sufit 3,5 × 2,8');
  });

  it('poddasze', () => {
    const p = quickAtticProject(createAttic({ width: 800, length: 1000 }));
    expect(refreshAutoName(p).name).toBe(p.name);
    p.attics![0].length = 1200;
    expect(refreshAutoName(p).name).toBe('Poddasze 8 × 12');
  });

  it('większy plan: nazwa mówi, co na nim jest', () => {
    const p = quickProject({ ...base, mode: 'wall', length: 420, width: 0 });
    p.ceilings.push(createCeiling(p, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]));
    p.ceilings.push(createCeiling(p, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]));
    expect(refreshAutoName(p).name).toBe('Plan: 1 ściana, 2 sufity');
  });

  it('pusty projekt nazywa się po pierwszym pokoju, a wpisana nazwa zostaje', () => {
    const blank = createProject();
    expect(isAutoName(blank)).toBe(true);
    const room = quickProject({ ...base, mode: 'ceiling', length: 300, width: 300 });
    const drawn = { ...blank, nodes: room.nodes, ceilings: room.ceilings };
    expect(refreshAutoName(drawn).name).toBe('Sufit 3 × 3');

    const typed = { ...drawn, name: 'Łazienka Kowalskich', autoName: false };
    expect(refreshAutoName(typed).name).toBe('Łazienka Kowalskich');
    // ręcznie wpisana nazwa, która wygląda jak domyślna, też zostaje
    const typedLike = { ...drawn, name: 'Sufit 9 × 9', autoName: false };
    expect(refreshAutoName(typedLike).name).toBe('Sufit 9 × 9');
  });

  it('stare projekty bez znacznika: rozpoznanie po wzorze nazwy; kopia i przykład zostają', () => {
    const p = quickProject({ ...base, mode: 'wall', length: 420, width: 0 });
    delete p.autoName;
    expect(isAutoName(p)).toBe(true);
    expect(isAutoName({ ...p, name: 'Przykład: pokój z garderobą' })).toBe(false);
    const copy = duplicateProject(p);
    expect(copy.name).toBe('Ściana 4,2 × 2,6 (kopia)');
    expect(isAutoName(copy)).toBe(false);
    expect(isAutoName(createProject('Projekt z pliku'))).toBe(false);
  });
});
