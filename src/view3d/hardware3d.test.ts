import { describe, expect, it } from 'vitest';
import { hardwareExtent, hardwareShape, type HardwareKind } from './hardware3d';
import { hatProfile, polygonArea, profileOutline } from './profiles';

const KINDS: HardwareKind[] = ['nonius', 'es', 'attic', 'angle', 'cross', 'level', 'splice', 'uaAngle'];

describe('kształty osprzętu 3D', () => {
  it('każdy rodzaj ma bryły, a jakość niska pomija wkręty i kotwy', () => {
    for (const k of KINDS) {
      const full = hardwareShape(k, 0.2);
      const low = hardwareShape(k, 0.2, false);
      expect(full.boxes.length, k).toBeGreaterThan(1);
      expect(low.cyls, k).toHaveLength(0);
      expect(low.boxes, k).toEqual(full.boxes);
      // lekkie siatki: telefon rysuje setki takich elementów
      expect(full.boxes.length + full.cyls.length, k).toBeLessThanOrEqual(12);
    }
  });

  it('wieszaki sięgają od profilu do podłoża na zadaną długość', () => {
    for (const k of ['nonius', 'es', 'attic', 'angle'] as const)
      for (const len of [0.004, 0.05, 0.2, 0.6]) {
        const [min, max] = hardwareExtent(hardwareShape(k, len, false));
        expect(max[1], `${k} ${len}`).toBeCloseTo(len, 6);
        // chwyta profil: schodzi poniżej jego otwartej strony, ale nie pod środnik (27 mm)
        expect(min[1], `${k} ${len}`).toBeLessThanOrEqual(0);
        expect(min[1], `${k} ${len}`).toBeGreaterThan(-0.027);
      }
  });

  it('wieszak noniuszowy: przy dużym zwieszeniu dwie części z zakładem, przy małym jedna', () => {
    expect(hardwareShape('nonius', 0.3).boxes.length).toBe(hardwareShape('nonius', 0.05).boxes.length + 1);
    expect(hardwareShape('nonius', 0.3).cyls.length).toBe(3);
  });

  it('strzemiona obejmują CD 60 z zewnątrz, łącznik wzdłużny mieści się w środku', () => {
    for (const k of ['nonius', 'es', 'attic', 'cross'] as const) {
      const [min, max] = hardwareExtent(hardwareShape(k, 0.1, false));
      expect(max[2]).toBeGreaterThan(0.03);
      expect(min[2]).toBeLessThan(-0.03);
      expect(max[2] - min[2]).toBeLessThan(0.07);
    }
    const [min, max] = hardwareExtent(hardwareShape('splice', 0));
    expect(max[2]).toBeLessThan(0.03);
    expect(min[2]).toBeGreaterThan(-0.03);
    expect(max[0] - min[0]).toBeCloseTo(0.1);
    expect(max[1]).toBeLessThan(0);
    expect(min[1]).toBeGreaterThan(-0.027);
  });

  it('łącznik krzyżowy sięga pod profil nośny, w ranty montażowego; jednopoziomowy wychodzi w bok', () => {
    const cross = hardwareExtent(hardwareShape('cross', 0));
    expect(cross[0][1]).toBeLessThan(-0.027);
    expect(cross[0][1]).toBeGreaterThan(-0.054);
    const level = hardwareExtent(hardwareShape('level', 0, false));
    expect(level[1][2]).toBeGreaterThan(0.08);
    expect(level[0][2]).toBeGreaterThan(-0.03);
  });
});

describe('profil kapeluszowy', () => {
  it('przekrój omega: grzbiet po stronie płyt, dwie półki po stronie podłoża', () => {
    // profil poziomy na stropie: a = wysokość 15 mm, b = szerokość 80 mm, grzbiet od spodu
    const pts = profileOutline(hatProfile('along', 'a-'), 0.015, 0.08);
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.015, 3);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(0.08, 3);
    // przy podłożu (a = +7,5 mm) blacha tylko na półkach po 16 mm, w środku pusto
    const top = pts.filter((q) => q.x > 0.006).map((q) => Math.abs(q.y));
    expect(Math.min(...top)).toBeGreaterThan(0.02);
    // przy płytach (a = −7,5 mm) grzbiet ok. 44–48 mm
    const crown = pts.filter((q) => q.x < -0.006).map((q) => q.y);
    expect(Math.max(...crown) - Math.min(...crown)).toBeGreaterThan(0.04);
    expect(Math.max(...crown) - Math.min(...crown)).toBeLessThan(0.05);
    // cienka blacha, nie pełna bryła
    expect(polygonArea(pts)).toBeLessThan(0.015 * 0.08 * 0.1);
  });
});
