import { describe, expect, it } from 'vitest';
import { createProject, quickProject } from '../model/factory';
import { addWalls } from '../model/ops';
import { wallThickness } from '../ui/wallStyle';
import { rectRoomsClear } from './rooms';

const base = { height: 260, doors: 0, windows: 0, withCeiling: false, wallSystemId: 'W-CW75-1', ceilingSystemId: 'S-CD-2P-1' } as const;

describe('wymiar pokoju w świetle (od lica do lica)', () => {
  it('pokój z kreatora: w świetle tyle, ile wpisano, choć ściany po osi są dłuższe', () => {
    const t = wallThickness(quickProject({ ...base, mode: 'room', length: 360, width: 420 }).walls[0]);
    const p = quickProject({ ...base, mode: 'room', length: 360, width: 420, wallThickness: t });
    const r = rectRoomsClear(p, wallThickness);
    expect(r).toHaveLength(1);
    expect(r[0].w).toBeCloseTo(360, 5);
    expect(r[0].h).toBeCloseTo(420, 5);
  });

  it('pokój narysowany po osi 400 × 300: w świetle o grubość ścianki mniej', () => {
    const p = createProject();
    const pts = [{ x: 0, y: 0 }, { x: 400, y: 0 }, { x: 400, y: 300 }, { x: 0, y: 300 }];
    pts.forEach((pt, i) => addWalls(p, pt, pts[(i + 1) % 4]));
    const t = wallThickness(p.walls[0]);
    const [r] = rectRoomsClear(p, wallThickness);
    expect(r.w).toBeCloseTo(400 - t, 5);
    expect(r.h).toBeCloseTo(300 - t, 5);
    expect(r.center).toEqual({ x: 200, y: 150 });
  });

  it('działówka dzieli pokój na dwa – każdy ma swój wymiar', () => {
    const p = createProject();
    const pts = [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 300 }, { x: 0, y: 300 }];
    pts.forEach((pt, i) => addWalls(p, pt, pts[(i + 1) % 4]));
    addWalls(p, { x: 200, y: 0 }, { x: 200, y: 300 });
    const t = wallThickness(p.walls[0]);
    const r = rectRoomsClear(p, wallThickness).sort((a, b) => a.w - b.w);
    expect(r).toHaveLength(2);
    expect(r[0].w).toBeCloseTo(200 - t, 5);
    expect(r[1].w).toBeCloseTo(400 - t, 5);
    expect(r[0].h).toBeCloseTo(300 - t, 5);
  });

  it('pokój z murów: linia to lico, wymiar się nie różni – bez dodatkowego opisu', () => {
    const p = quickProject({ ...base, mode: 'lining', length: 300, width: 400 });
    expect(rectRoomsClear(p, wallThickness)).toEqual([]);
  });

  it('pojedyncza ściana – nie ma pokoju', () => {
    const p = quickProject({ ...base, mode: 'wall', length: 400, width: 0 });
    expect(rectRoomsClear(p, wallThickness)).toEqual([]);
  });
});
