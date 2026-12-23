import { describe, expect, it } from 'vitest';
import { quickProject, createProject, type QuickInput } from '../model/factory';
import { plural, projectSummary } from './projectSummary';

const q: QuickInput = { mode: 'room', length: 400, width: 300, height: 260, wallSystemId: 'W-CW75-1', ceilingSystemId: 'S-CD-2P-1', withCeiling: true, doors: 1, windows: 0 };

describe('projectSummary', () => {
  it('odmiana', () => {
    expect([1, 2, 5, 12, 22, 25].map((n) => plural(n, 'ściana', 'ściany', 'ścian'))).toEqual(['1 ściana', '2 ściany', '5 ścian', '12 ścian', '22 ściany', '25 ścian']);
  });
  it('opisy projektów', () => {
    expect(projectSummary(quickProject(q))).toBe('4 ściany, 1 sufit');
    expect(projectSummary(quickProject({ ...q, mode: 'wall' }))).toBe('1 ściana z drzwiami');
    expect(projectSummary(quickProject({ ...q, mode: 'lining', withCeiling: false }))).toBe('okładziny 4 ścian');
    expect(projectSummary(createProject())).toBe('pusty – narysuj plan');
  });
});
