import { describe, expect, it } from 'vitest';
import { boardById } from '../catalog/rigips';
import { isMakerPref, quickCeilingPick, quickWallPick, thicknessCm } from './quickChoice';
import { makerOf } from './recommend';

describe('quickWallPick', () => {
  it('Rigips: zwykła działowa to CW 75 z płytą GKB, cienka CW 50', () => {
    const p = quickWallPick('partition', 'plain', 'rigips', 270)!;
    expect(p.system.profile).toBe(75);
    expect(p.system.layers).toBe(1);
    expect(boardById(p.boardId).type).toMatch(/GKB\)?$/);
    expect(quickWallPick('thin', 'plain', 'rigips', 270)!.system.profile).toBe(50);
  });

  it('płyta do łazienki jest impregnowana, ogniowa daje klasę EI z karty', () => {
    expect(boardById(quickWallPick('partition', 'humid', 'rigips', 270)!.boardId).moisture).toBeTruthy();
    expect(quickWallPick('partition', 'fire', 'rigips', 270)!.fire).toBeGreaterThanOrEqual(30);
  });

  it('każdy producent ma swój system; „nie wiem” to Rigips', () => {
    for (const m of ['rigips', 'knauf', 'norgips', 'siniat'] as const) expect(makerOf(quickWallPick('partition', 'plain', m, 270)!.system)).toBe(m);
    expect(makerOf(quickWallPick('partition', 'plain', 'any', 270)!.system)).toBe('rigips');
  });

  it('bez ścian specjalnych: Siniat z płytą ogniową nie podsuwa ściany RTG z ołowiem', () => {
    const p = quickWallPick('partition', 'fire', 'siniat', 270)!;
    expect(p.system.sideB).toBeUndefined();
    expect(p.system.name).not.toMatch(/RTG/);
  });

  it('okładzina przy murze to jednostronny ruszt CW 50; Norgips jej nie ma, ma za to płytę na klej', () => {
    const r = quickWallPick('lining', 'plain', 'rigips', 270)!;
    expect(r.system.sides).toBe(1);
    expect(r.system.profile).toBe(50);
    expect(quickWallPick('lining', 'plain', 'norgips', 270)).toBeUndefined();
    expect(makerOf(quickWallPick('glued', 'plain', 'norgips', 270)!.system)).toBe('norgips');
  });

  it('wysoka ściana: system z karty, który wytrzyma tę wysokość', () => {
    const p = quickWallPick('partition', 'plain', 'rigips', 600)!;
    expect(p.maxHeight ?? 0).toBeGreaterThanOrEqual(600);
  });

  it('gdy brak odmiany z jedną warstwą – zamiennik z dwiema (Knauf: ogniowa okładzina W626)', () => {
    const p = quickWallPick('lining', 'fire', 'knauf', 270)!;
    expect(p.system.layers).toBe(2);
    expect(p.fire).toBeGreaterThanOrEqual(30);
  });

  it('okładziny murów: przykręcana na CD i płyta na klej; grubość w cm', () => {
    expect(quickWallPick('cd', 'plain', 'rigips', 270)!.system.frame).toBe('cd-lining');
    const g = quickWallPick('glued', 'plain', 'siniat', 270)!;
    expect(g.system.frame).toBe('glued');
    expect(thicknessCm(quickWallPick('partition', 'plain', 'rigips', 270)!)).toBe(10);
  });

  it('zwykła płyta nie zamienia się po cichu w cementową ani specjalną, gdy jest system na zwykłej', () => {
    // Knauf, okładzina 3,5–4 m: wcześniej wychodziła przedścianka z płyt cementowych (Aquapanel)
    for (const h of [350, 400]) {
      const p = quickWallPick('lining', 'plain', 'knauf', h)!;
      expect(boardById(p.boardId).kind).not.toBe('cement');
    }
    // Rigips, bardzo wysoka ściana: jeśli coś jest w katalogu, to nie na Glasroc X Ocean, gdy pasuje zwykła płyta
    const tall = quickWallPick('partition', 'plain', 'rigips', 600)!;
    expect(boardById(tall.boardId).screws).toBeUndefined();
    // gdy producent ma do łazienki tylko płytę cementową, zostaje ona jako jedyna możliwość
    expect(boardById(quickWallPick('cd', 'humid', 'knauf', 270)!.boardId).kind).toBe('cement');
  });

  it('brak systemu u producenta = undefined', () => {
    expect(quickWallPick('partition', 'plain', 'rigips', 270, [])).toBeUndefined();
  });
});

describe('quickCeilingPick', () => {
  it('sufit podwieszany i przy stropie wg producenta', () => {
    const s = quickCeilingPick('suspended', 'plain', 'rigips')!;
    expect(s.system.kind).not.toBe('direct');
    expect(quickCeilingPick('direct', 'humid', 'norgips')!.system.maker).toBe('norgips');
    expect(quickCeilingPick('direct', 'plain', 'knauf')).toBeUndefined();
  });
});

it('isMakerPref', () => {
  expect(isMakerPref('knauf')).toBe(true);
  expect(isMakerPref('atlas')).toBe(false);
  expect(isMakerPref(undefined)).toBe(false);
});
