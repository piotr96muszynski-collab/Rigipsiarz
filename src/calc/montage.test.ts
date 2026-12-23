import { describe, expect, it } from 'vitest';
import { analyzeJunctions } from '../geometry/geometry';
import { quickProject, type QuickInput } from '../model/factory';
import { wallLayout } from './layout';
import { boardStartNote, ceilingDropCm, firstBoardWidthCm, studAxesFromStart, workSteps } from './montage';

const room = () =>
  quickProject({ mode: 'room', length: 480, width: 360, height: 275, doors: 1, windows: 0, wallSystemId: 'W-CW75-1', withCeiling: false } as QuickInput);
const layouts = (p = room()) => {
  const j = analyzeJunctions(p);
  return p.walls.map((w) => wallLayout(p, w, j.get(w.id)!));
};

describe('osie słupków na ekranie Montaż', () => {
  it('w pokoju liczone od końca profilu UW: bez wartości ujemnych i nie dłuższe niż UW', () => {
    for (const l of layouts()) {
      const xs = studAxesFromStart(l);
      const uw = l.tracks.find((t) => t.kind === 'ceiling')!;
      expect(xs[0]).toBe(0);
      expect(Math.max(...xs)).toBeLessThanOrEqual(Math.round((uw.x1 - uw.x0) * 100));
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
    }
  });
  it('ściana przechodząca przez narożnik: słupek z -4 cm staje się zerem', () => {
    const l = layouts()[0];
    expect(l.frameStart).toBeLessThan(0);
    expect(l.studs.some((s) => s.x < 0)).toBe(true);
    expect(studAxesFromStart(l)[0]).toBe(0);
  });
});

describe('opis pierwszej płyty', () => {
  it('nie mówi o pełnym arkuszu, gdy pierwsza płyta jest docięta', () => {
    const face = layouts()[0].faces[0];
    expect(firstBoardWidthCm(face)).toBeLessThan(120);
    expect(boardStartNote(face)).not.toMatch(/pełnego arkusza/);
    expect(boardStartNote(face)).toMatch(`${firstBoardWidthCm(face)} cm`);
  });
  it('pełny arkusz, gdy pierwsza płyta ma 120 cm', () => {
    const p = quickProject({ mode: 'wall', length: 480, width: 0, height: 260, doors: 0, windows: 0, wallSystemId: 'W-CW75-1' } as QuickInput);
    const face = layouts(p)[0].faces.find((f) => f.offset === 0)!;
    expect(firstBoardWidthCm(face)).toBe(120);
    expect(boardStartNote(face)).toMatch(/pełnego arkusza/);
  });
});

describe('obniżenie sufitu', () => {
  it('różnica stropu i spodu płyt w cm', () => {
    expect(ceilingDropCm({ slab: 275, ceiling: 250.4 })).toBe(25);
  });
});

describe('kolejność prac', () => {
  it('ściana na słupkach: UW, słupki, jedna strona, wełna, druga strona, szpachlowanie', () => {
    const s = workSteps({ kind: 'stud', sides: 2, wool: true, openings: true });
    const at = (re: RegExp) => s.findIndex((x) => re.test(x));
    expect(at(/profile UW/)).toBeLessThan(at(/słupki CW/));
    expect(at(/słupki CW/)).toBeLessThan(at(/jednej strony/));
    expect(at(/jednej strony/)).toBeLessThan(at(/wełnę/));
    expect(at(/wełnę/)).toBeLessThan(at(/drugiej strony/));
    expect(s[s.length - 1]).toMatch(/Zaszpachluj/);
    expect(s.join(' ')).toMatch(/1 cm krócej/);
    expect(s.join(' ')).toMatch(/belka nad otworem/);
  });
  it('ściana z płytami z jednej strony nie ma kroku „druga strona”', () => {
    expect(workSteps({ kind: 'stud', sides: 1 }).join(' ')).not.toMatch(/drugiej strony/);
  });
  it('płyty na klej bez słupków, sufit z paroizolacją ma krok folii', () => {
    expect(workSteps({ kind: 'glued' }).join(' ')).not.toMatch(/słupk/);
    expect(workSteps({ kind: 'ceiling-hung', vapor: true }).join(' ')).toMatch(/paroizolacyjną/);
    expect(workSteps({ kind: 'ceiling-hung', twoLevel: true }).join(' ')).toMatch(/profile główne/);
  });
  it('każdy rodzaj ma co najmniej 3 kroki', () => {
    for (const kind of ['stud', 'cd-lining', 'hat-lining', 'glued', 'point-fix', 'panel', 'ceiling-hung', 'ceiling-direct', 'ceiling-span', 'ceiling-fix', 'attic'] as const)
      expect(workSteps({ kind }).length).toBeGreaterThanOrEqual(3);
  });
});
