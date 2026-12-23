import { describe, expect, it } from 'vitest';
import { SUBVIEWS, stageOf, stagesFor, viewForStage, type Tab } from './stages';

describe('etapy pracy w nawigacji projektu', () => {
  it('każdy widok poza ustawieniami należy do dokładnie jednego etapu', () => {
    const tabs: Tab[] = ['plan', 'list', 'drawings', '3d'];
    for (const wide of [false, true]) {
      const all = stagesFor(wide).flatMap((s) => s.views.map((v) => v.id));
      expect([...all].sort()).toEqual([...tabs].sort());
    }
    expect(stageOf('settings')).toBeUndefined();
  });

  it('przypisuje widoki do etapów wymiary, materiały, montaż', () => {
    expect(stageOf('plan')).toBe('wymiary');
    expect(stageOf('list')).toBe('materialy');
    expect(stageOf('joints')).toBe('materialy');
    expect(stageOf('drawings')).toBe('montaz');
    expect(stageOf('3d')).toBe('montaz');
  });

  it('plan nie ma drugiego widoku (lista ścian jest w panelu planu)', () => {
    for (const wide of [false, true]) expect(stagesFor(wide)[0].views.map((v) => v.id)).toEqual(['plan']);
  });

  it('zakupy mają jeden widok, wykończenie otwiera się z listy', () => {
    expect(stagesFor(false).find((s) => s.id === 'materialy')!.views.map((v) => v.id)).toEqual(['list']);
    expect(SUBVIEWS.joints).toBe('list');
  });

  it('dolny pasek ma trzy części nazwane po tym, co pokazują', () => {
    for (const wide of [false, true]) {
      expect(stagesFor(wide).map((s) => s.label)).toEqual(['Plan', 'Zakupy', 'Montaż']);
    }
  });

  it('etap otwiera ostatnio oglądany widok, a za pierwszym razem pierwszy', () => {
    expect(viewForStage('materialy', {})).toBe('list');
    // wykończenie jest częścią zakupów, a nie osobną zakładką
    expect(viewForStage('materialy', { materialy: 'joints' })).toBe('list');
    expect(viewForStage('montaz', { montaz: '3d' })).toBe('3d');
    // zapamiętany widok z innego etapu jest ignorowany
    expect(viewForStage('wymiary', { wymiary: 'joints' })).toBe('plan');
  });
});
