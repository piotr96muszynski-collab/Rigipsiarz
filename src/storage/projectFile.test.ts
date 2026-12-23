import { describe, expect, it } from 'vitest';
import { WALL_SYSTEMS, type CustomCatalog } from '../catalog/rigips';
import { calculateProject } from '../calc/materials';
import { sampleProject } from '../model/factory';
import type { Project } from '../model/types';
import {
  asImportedCopy,
  backupFile,
  importStatus,
  isProjectFileText,
  mergeCustomSystems,
  mergePrices,
  normalizeProject,
  parseProjectFile,
  planBackupRestore,
  projectFile,
  projectFileName,
  safeName,
  serializeProjectFile,
  usedSystemIds,
} from './projectFile';

const NOW = new Date(2026, 11, 23, 12).getTime();

function customWall(id: string) {
  return { ...WALL_SYSTEMS[0], id, name: `Własny ${id}`, custom: true };
}

function withCustom(p: Project, id: string): Project {
  const q = structuredClone(p);
  q.walls[0].systemId = id;
  return q;
}

describe('plik projektu', () => {
  it('zapis i odczyt dają ten sam projekt i te same materiały', () => {
    const p = sampleProject();
    const back = parseProjectFile(serializeProjectFile(projectFile(p, { walls: [], ceilings: [] }, { now: NOW })));
    expect(back.kind).toBe('projekt');
    expect(back.projects).toHaveLength(1);
    expect(back.projects[0]).toEqual(p);
    expect(calculateProject(back.projects[0])).toEqual(calculateProject(p));
  });

  it('dołącza tylko użyte systemy własne', () => {
    const custom: CustomCatalog = { walls: [customWall('U-W-a'), customWall('U-W-b')], ceilings: [] };
    const p = withCustom(sampleProject(), 'U-W-b');
    expect(usedSystemIds(p).has('U-W-b')).toBe(true);
    const f = projectFile(p, custom, { now: NOW });
    expect(f.customSystems.walls.map((s) => s.id)).toEqual(['U-W-b']);
  });

  it('kopia zawiera wszystkie projekty, systemy własne i ceny', () => {
    const a = sampleProject();
    const b = sampleProject();
    const f = parseProjectFile(serializeProjectFile(backupFile([a, b], { walls: [customWall('U-W-a')], ceilings: [] }, { x: 12.5 }, { now: NOW })));
    expect(f.kind).toBe('kopia');
    expect(f.projects.map((p) => p.id)).toEqual([a.id, b.id]);
    expect(f.customSystems.walls).toHaveLength(1);
    expect(f.prices).toEqual({ x: 12.5 });
  });

  it('nazwa pliku jest bezpieczna dla Windows i telefonu', () => {
    const p = { ...sampleProject(), name: 'Mieszkanie: ul. Długa 5/12 "B"' };
    expect(projectFileName(projectFile(p, { walls: [], ceilings: [] }, { now: NOW }))).toBe('Mieszkanie ul. Dluga 5 12 B 2026-12-23.rigipsiarz.json');
    expect(projectFileName(backupFile([], { walls: [], ceilings: [] }, {}, { now: NOW }))).toBe('Rigipsiarz kopia 2026-12-23.rigipsiarz.json');
    expect(safeName('Łazienka – żółta ściana')).toBe('Lazienka - zolta sciana');
    expect(safeName('   ')).toBe('Projekt');
    expect(safeName('..ukryty')).toBe('ukryty');
  });

  it('rozpoznaje plik Rigipsiarza i odrzuca inne', () => {
    const text = serializeProjectFile(projectFile(sampleProject(), { walls: [], ceilings: [] }));
    expect(isProjectFileText(text)).toBe(true);
    expect(isProjectFileText('{"format":"pomiar","rooms":[]}')).toBe(false);
    expect(isProjectFileText('nie json')).toBe(false);
    expect(() => parseProjectFile('nie json')).toThrow(/nie da się odczytać/);
    expect(() => parseProjectFile('{"format":"pomiar"}')).toThrow(/nie jest plik projektu/);
    expect(() => parseProjectFile('{"format":"rigipsiarz","version":99,"projects":[]}')).toThrow(/nowsza wersja/);
    expect(() => parseProjectFile('{"format":"rigipsiarz","version":1,"projects":[{"id":"x"}]}')).toThrow(/uszkodzony/);
  });

  it('uzupełnia brakujące pola starszego projektu', () => {
    const p = sampleProject() as Partial<Project>;
    delete p.ceilings;
    delete p.bought;
    const n = normalizeProject(p)!;
    expect(n.ceilings).toEqual([]);
    expect(n.bought).toEqual({});
    expect(normalizeProject({ id: 'a', walls: [], nodes: [] })).toBeNull();
    expect(normalizeProject('x')).toBeNull();
  });

  it('porównuje z projektami na urządzeniu', () => {
    const p = sampleProject();
    expect(importStatus(p, [])).toBe('new');
    expect(importStatus(p, [p])).toBe('same');
    expect(importStatus({ ...p, updatedAt: p.updatedAt + 1 }, [p])).toBe('fileNewer');
    expect(importStatus({ ...p, updatedAt: p.updatedAt - 1 }, [p])).toBe('localNewer');
  });

  it('kopia: dodaje brakujące, podmienia starsze, nie rusza nowszych', () => {
    const base = sampleProject();
    const onlyFile = sampleProject();
    const newerHere = sampleProject();
    const local = [base, { ...newerHere, updatedAt: newerHere.updatedAt + 10 }];
    const file = backupFile([{ ...base, updatedAt: base.updatedAt + 5 }, onlyFile, newerHere], { walls: [], ceilings: [] }, {});
    const plan = planBackupRestore(file, local);
    expect(plan.added).toBe(1);
    expect(plan.updated).toBe(1);
    expect(plan.skipped).toBe(1);
    expect(plan.save.map((p) => p.id).sort()).toEqual([base.id, onlyFile.id].sort());
  });

  it('kopia projektu z pliku dostaje nowe id', () => {
    const p = sampleProject();
    const c = asImportedCopy(p, NOW);
    expect(c.id).not.toBe(p.id);
    expect(c.name).toBe(`${p.name} (z pliku)`);
    expect(c.walls).toEqual(p.walls);
  });

  it('systemy własne i ceny z pliku nie nadpisują tutejszych', () => {
    const local: CustomCatalog = { walls: [customWall('U-W-a')], ceilings: [] };
    const incoming: CustomCatalog = { walls: [{ ...customWall('U-W-a'), name: 'inna' }, customWall('U-W-c')], ceilings: [] };
    const m = mergeCustomSystems(local, incoming);
    expect(m.added).toBe(1);
    expect(m.catalog.walls.map((s) => s.name)).toEqual(['Własny U-W-a', 'Własny U-W-c']);
    expect(mergePrices({ a: 1 }, { a: 2, b: 3 })).toEqual({ a: 1, b: 3 });
  });
});
