import { boardLengthLabel, type BoardLengthPref } from '../calc/boardLength';
import { PROFILE_FAMILIES, profileLengthLabel, type AppProfileLengths } from '../calc/profileLength';
import { DEFAULT_WOOL, WOOL_THICKNESSES, woolProductById, type WoolChoice } from '../catalog/insulation';

/**
 * Krótkie wartości wierszy ustawień („Zapas na docinki … 10%”). Wiersz pokazuje, co jest wybrane,
 * a dopiero dotknięcie otwiera wybór – jak w ustawieniach telefonu.
 */

/** Jedno zdanie bez żargonu pod wyborem długości płyt i profili */
export const LENGTH_HINT = 'Auto dobiera najkrótszą, która pasuje. Zmień, jeśli w Twoim sklepie jest tylko jedna długość.';

export const wasteValue = (enabled: boolean, waste: number) => (enabled && waste > 0 ? `${waste}%` : 'Bez zapasu');

/** cm → „2,60 m” */
export const metersValue = (cm: number) => `${(cm / 100).toFixed(2).replace('.', ',')} m`;

/** Długość płyt: „Auto” albo „2,6 m”; w projekcie bez własnego wyboru – wartość z aplikacji */
export function boardLengthValue(v: BoardLengthPref | undefined, inherit?: BoardLengthPref): string {
  const eff = v ?? inherit ?? 'auto';
  return eff === 'auto' ? 'Auto' : boardLengthLabel(eff);
}

/** Długości profili: „Auto”, gdy wszystkie automatycznie, inaczej tylko zmienione („CW 3 m, CD 4 m”) */
export function profileLengthsValue(v: AppProfileLengths): string {
  const set = PROFILE_FAMILIES.filter((f) => v[f] !== undefined && v[f] !== 'auto');
  if (!set.length) return 'Auto';
  return set.map((f) => `${f} ${profileLengthLabel(v[f]!)}`).join(', ');
}

/**
 * Wełna: marka, gdy wszystkie grubości są z jednej („Isover”), „Różne” przy mieszance,
 * „Własne” przy samych opakowaniach wpisanych ręcznie.
 */
export function woolValue(wool: Record<string, WoolChoice> | undefined): string {
  const brands = WOOL_THICKNESSES.map((t) => {
    const c = wool?.[String(t)];
    if (c?.customM2) return 'Własne';
    return woolProductById(c?.productId ?? DEFAULT_WOOL[t])?.brand ?? '';
  });
  const uniq = [...new Set(brands.filter(Boolean))];
  return uniq.length === 1 ? uniq[0] : 'Różne';
}
