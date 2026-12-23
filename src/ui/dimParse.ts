// Odczyt wpisanego wymiaru: liczba z opcjonalną jednostką (mm/cm/m). Bez jednostki zgadujemy ją z pola
// (m albo cm), z kształtu liczby i z dozwolonego zakresu. Używane przez DimInput i dużą klawiaturę.

export type DimUnit = 'm' | 'cm' | 'mm';
export type FieldUnit = 'm' | 'cm';

const FACTOR: Record<DimUnit, number> = { m: 100, cm: 1, mm: 0.1 };

/** Liczba z tekstu („2,5”, „2.5 m”, „250cm”) albo null */
export function splitDim(text: string): { n: number; unit?: DimUnit; decimal: boolean } | null {
  const m = text
    .trim()
    .toLowerCase()
    .replace(',', '.')
    .match(/^(\d+(?:\.\d*)?|\.\d+)\s*(mm|cm|m)?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  return { n, unit: m[2] as DimUnit | undefined, decimal: m[1].includes('.') };
}

export const toCm = (n: number, unit: DimUnit) => Math.round(n * FACTOR[unit] * 10) / 10;

/**
 * Jednostka liczby wpisanej bez jednostki.
 * Pole w cm: centymetry. Pole w m: liczba z przecinkiem albo całkowita poniżej 10 to metry („2,6”, „4”),
 * całkowita od 10 w górę to centymetry („19”, „260”) – nikt nie stawia ściany z płyt na 19 m,
 * a 19 cm to zwykły kawałek. Gdy tak odczytana wartość wypada poza zakres pola, a w innej jednostce
 * się mieści (np. „2450” jako mm w polu wysokości do 10 m, „0,9” jako m w polu szerokości drzwi), bierzemy tę
 * jednostkę – ale liczby całkowitej od 10 nie zamieniamy na metry.
 */
export function guessUnit(text: string, field: FieldUnit, min = -Infinity, max = Infinity): DimUnit {
  const d = splitDim(text);
  if (!d) return field;
  if (d.unit) return d.unit;
  const first: DimUnit = field === 'cm' ? 'cm' : d.decimal || d.n < 10 ? 'm' : 'cm';
  const ok = (u: DimUnit) => {
    const cm = toCm(d.n, u);
    return cm >= min && cm <= max;
  };
  if (ok(first)) return first;
  // liczba całkowita od 10 nigdy nie staje się metrami („19” to nie 19 m) – wtedy pole pokaże błąd zakresu
  const bigInt = !d.decimal && d.n >= 10;
  return (['m', 'cm', 'mm'] as DimUnit[]).find((u) => u !== first && !(u === 'm' && bigInt) && ok(u)) ?? first;
}

/** Wpis → cm. forced = jednostka wybrana ręcznie (klawiatura); bez niej zgadujemy (guessUnit). */
export function parseDim(text: string, field: FieldUnit, min?: number, max?: number, forced?: DimUnit): { cm: number; unit: DimUnit } | null {
  const d = splitDim(text);
  if (!d) return null;
  const unit = d.unit ?? forced ?? guessUnit(text, field, min, max);
  return { cm: toCm(d.n, unit), unit };
}

/** cm → tekst w danej jednostce, z przecinkiem: 260 → „2,6” (m), „260” (cm), „2600” (mm) */
export function formatDim(cm: number, unit: DimUnit): string {
  const v = cm / FACTOR[unit];
  const digits = unit === 'm' ? 3 : unit === 'cm' ? 1 : 0;
  return String(+v.toFixed(digits)).replace('.', ',');
}

/** Najwięcej cyfr po przecinku przy wpisywaniu */
const MAX_DECIMALS: Record<DimUnit, number> = { m: 3, cm: 1, mm: 0 };
const MAX_LEN = 7;

/**
 * Klawisz dużej klawiatury: cyfra, „,” albo „back”. fresh = na ekranie jest jeszcze stara wartość –
 * pierwsza cyfra ją zastępuje (jak w kalkulatorze), a „back” ją czyści.
 */
export function pressKey(text: string, key: string, fresh: boolean, unit: DimUnit = 'm'): string {
  if (key === 'back') return fresh ? '' : text.slice(0, -1);
  const base = fresh ? '' : text;
  if (key === ',' || key === '.') {
    if (base.includes(',') || MAX_DECIMALS[unit] === 0) return base;
    return (base === '' ? '0' : base) + ',';
  }
  if (!/^\d$/.test(key)) return text;
  if (base.length >= MAX_LEN) return base;
  const comma = base.indexOf(',');
  if (comma >= 0 && base.length - comma - 1 >= MAX_DECIMALS[unit]) return base;
  if (base === '0') return key; // bez zer wiodących
  return base + key;
}
