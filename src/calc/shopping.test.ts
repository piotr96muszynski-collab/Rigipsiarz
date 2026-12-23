import { describe, expect, it } from 'vitest';
import { PRODUCTS } from '../catalog/rigips';
import { quickProject, type QuickInput } from '../model/factory';
import { calculateProject, type MaterialLine } from './materials';
import { NOT_COUNTED, emptyListHint, itemPurpose, itemSubline, itemTitle, projectWarnings, shareHeader } from './shopping';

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

describe('lista zakupów w prostych słowach', () => {
  it('każda pozycja ściany z drzwiami mówi, po co jest', () => {
    const calc = calculateProject(quickProject(base));
    for (const l of calc.total) expect(itemPurpose(l), l.name).toBeTruthy();
  });

  it('opisy typowych pozycji', () => {
    expect(itemPurpose({ pid: 'CW75', group: 'Profile' })).toBe('słupki pionowe ściany');
    expect(itemPurpose({ pid: 'UW75', group: 'Profile' })).toContain('podłogę i sufit');
    expect(itemPurpose({ pid: 'LN9', group: 'Mocowanie' })).toContain('pchełki');
    expect(itemPurpose({ pid: 'KOLEK', group: 'Mocowanie' })).toContain('betonu');
    expect(itemPurpose({ pid: 'TASMA_ROZDZ', group: 'Wykończenie' })).toContain('nie pękało');
    expect(itemPurpose({ pid: 'NAROZNIK_WEWN', group: 'Wykończenie' })).toContain('kąty wewnętrzne');
    expect(itemPurpose({ pid: 'MASA_WYK', group: 'Wykończenie' })).toContain('druga');
  });

  it('prawie każdy produkt z katalogu ma opis', () => {
    const missing = Object.values(PRODUCTS).filter((p) => !itemPurpose({ pid: p.id, group: p.group }));
    expect(missing.map((p) => p.id)).toEqual([]);
  });

  it('opakowania: ile potrzeba i ile jest w opakowaniu', () => {
    const l: MaterialLine = { key: 'KOLEK', pid: 'KOLEK', group: 'Mocowanie', name: 'Kołek', qty: 28, unit: 'szt.', packs: 1, packUnit: 'opak.', packSize: 100 };
    expect(itemSubline(l)).toBe('mocuje profile do betonu i cegły · potrzeba 28 szt., w opak. 100 szt.');
  });

  it('płyty: zapas widać osobno, żeby wykonawca sam zdecydował', () => {
    // ściana 2,4 m: dokładnie 2 arkusze 120 cm na stronę, zapas 10% dolicza piąty
    const p = quickProject({ ...base, length: 240, doors: 0 });
    const board = calculateProject(p).total.find((l) => l.group === 'Płyty')!;
    expect(board.qty).toBe(5);
    expect(board.spare).toBe(1);
    expect(itemSubline(board)).toContain('4 + 1 na zapas');
    p.settings.wasteEnabled = false;
    const noWaste = calculateProject(p).total.find((l) => l.group === 'Płyty')!;
    expect(noWaste.qty).toBe(4);
    expect(noWaste.spare).toBeUndefined();
  });

  it('krótki opis płyt bez długiej listy przyczyn odpadu', () => {
    const calc = calculateProject(quickProject(base));
    const board = calc.total.find((l) => l.group === 'Płyty')!;
    expect(board.note).toMatch(/m² bez zapasu/);
    expect(board.note).not.toContain('szachtu');
  });

  it('nazwa profilu bez długości, długość osobno', () => {
    expect(itemTitle({ name: 'Profil Rigips CW 75, dł. 2,6 m' } as MaterialLine)).toEqual({ title: 'Profil Rigips CW 75', length: '2,6 m' });
    expect(itemTitle({ name: 'Kołek 6×40' } as MaterialLine)).toEqual({ title: 'Kołek 6×40' });
  });

  it('lista mówi, czego nie liczy: gładź, grunt, ościeżnice, narzędzia', () => {
    const all = NOT_COUNTED.flatMap((g) => g.items).join(' ');
    for (const w of ['gładź', 'grunt', 'ościeżnice', 'wkrętarka', 'nożyce do blachy']) expect(all).toContain(w);
  });

  it('uwagi z wyliczeń: za wysoka ściana trafia na listę z nazwą elementu', () => {
    const p = quickProject({ ...base, height: 900, wallSystemId: 'W-CW50-1' });
    const w = projectWarnings(p, calculateProject(p));
    expect(w.length).toBeGreaterThan(0);
    expect(w[0].where).toBe('Ściana 1');
  });

  it('zwykła ściana nie ma uwag', () => {
    const p = quickProject(base);
    expect(projectWarnings(p, calculateProject(p))).toEqual([]);
  });

  it('nagłówek wysyłanej listy: wymiary, system i płyta', () => {
    const [line] = shareHeader(quickProject(base));
    expect(line).toMatch(/^Ściana 1: 4,2 × 2,75 m, .+, płyta GKB/);
  });

  it('nagłówek przy wielu elementach: podsumowanie', () => {
    const p = quickProject({ ...base, mode: 'room', withCeiling: true });
    expect(shareHeader(p)).toEqual(['ściany: 4, sufity: 1']);
  });
});

describe('pusta lista zakupów', () => {
  it('same mury: podpowiedź, że to mur, który już stoi', () => {
    const p = quickProject(base);
    for (const w of p.walls) w.kind = 'existing';
    expect(emptyListHint(p)).toBe('Narysowane ściany to mur, który już stoi. Dodaj ścianę z płyt albo okładzinę.');
  });
  it('pusty projekt: zwykła podpowiedź', () => {
    const p = quickProject(base);
    p.walls = [];
    expect(emptyListHint(p)).toContain('Dodaj ścianę lub sufit');
  });
});
