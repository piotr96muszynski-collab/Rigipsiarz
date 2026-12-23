import { describe, expect, it } from 'vitest';
import { boardLengthValue, metersValue, profileLengthsValue, wasteValue, woolValue } from './settingsSummary';

describe('wartości wierszy ustawień', () => {
  it('zapas', () => {
    expect(wasteValue(true, 10)).toBe('10%');
    expect(wasteValue(false, 10)).toBe('Bez zapasu');
    expect(wasteValue(true, 0)).toBe('Bez zapasu');
  });
  it('wysokość w metrach z dwoma miejscami', () => {
    expect(metersValue(260)).toBe('2,60 m');
    expect(metersValue(237.5)).toBe('2,38 m');
  });
  it('długość płyt: projekt bez wyboru bierze ustawienie aplikacji', () => {
    expect(boardLengthValue(undefined, 'auto')).toBe('Auto');
    expect(boardLengthValue(undefined, 260)).toBe('2,6 m');
    expect(boardLengthValue(300, 'auto')).toBe('3,0 m');
  });
  it('długości profili: tylko zmienione', () => {
    expect(profileLengthsValue({})).toBe('Auto');
    expect(profileLengthsValue({ CW: 'auto' })).toBe('Auto');
    expect(profileLengthsValue({ CW: 3, CD: 4 })).toBe('CW 3,0 m, CD 4,0 m');
  });
  it('wełna: marka, mieszanka albo własne', () => {
    expect(woolValue(undefined)).toBe('Isover');
    expect(woolValue({ '75': { customM2: 5 } })).toBe('Różne');
    expect(woolValue({ '50': { customM2: 5 }, '75': { customM2: 5 }, '100': { customM2: 5 }, '150': { customM2: 5 } })).toBe('Własne');
  });
});
