import { describe, expect, it } from 'vitest';
import { planCounts, planStatus, plural, type StatusInput } from './planStatus';

const base: StatusInput = { tool: 'select', layer: 'new', multi: false, picked: 0, empty: false, touch: true, hasWalls: true };

describe('planStatus', () => {
  it('pusty plan na telefonie kieruje do „Dodaj”', () => {
    expect(planStatus({ ...base, empty: true }).text).toContain('Dodaj');
    expect(planStatus({ ...base, empty: true }).done).toBe(false);
  });
  it('rysowanie ma przycisk Gotowe i mówi, co rysujesz', () => {
    const s = planStatus({ ...base, tool: 'wall' });
    expect(s.done).toBe(true);
    expect(s.text).toMatch(/^Ściana z płyt/);
    expect(planStatus({ ...base, tool: 'wall', layer: 'existing' }).text).toMatch(/^Mur/);
    expect(planStatus({ ...base, tool: 'room', layer: 'existing' }).text).toMatch(/^Pokój z murów/);
  });
  it('drzwi bez ścian: najpierw ściana', () => {
    expect(planStatus({ ...base, tool: 'door', hasWalls: false }).text).toContain('Najpierw narysuj ścianę');
  });
  it('na komputerze „kliknij” zamiast „dotknij”', () => {
    expect(planStatus({ ...base, touch: false, tool: 'window' }).text).toBe('Kliknij ściany w miejscu okna.');
  });
  it('zaznaczanie kilku liczy ściany', () => {
    expect(planStatus({ ...base, multi: true, picked: 3 }).text).toContain('3');
  });
  it('żaden komunikat nie jest dłuższy niż dwie linijki na telefonie', () => {
    const tools = ['select', 'wall', 'room', 'door', 'window', 'ceiling', 'attic'] as const;
    for (const tool of tools)
      for (const layer of ['new', 'existing'] as const) expect(planStatus({ ...base, tool, layer }).text.length).toBeLessThanOrEqual(80);
  });
});

describe('odmiana i licznik planu', () => {
  it('odmienia jak po polsku', () => {
    expect([1, 2, 5, 12, 22, 25].map((n) => plural(n, 'ściana', 'ściany', 'ścian'))).toEqual(['ściana', 'ściany', 'ścian', 'ścian', 'ściany', 'ścian']);
  });
  it('opis planu', () => {
    expect(planCounts({ walls: 3, existing: 0, ceilings: 1, attics: 0 })).toBe('3 ściany, 1 sufit');
    expect(planCounts({ walls: 0, existing: 4, ceilings: 0, attics: 0 })).toBe('4 mury');
    expect(planCounts({ walls: 0, existing: 0, ceilings: 0, attics: 0 })).toBe('Pusty plan');
  });
});
