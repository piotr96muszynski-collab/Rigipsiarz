import { describe, expect, it } from 'vitest';
import { formatDim, guessUnit, parseDim, pressKey } from './dimParse';

const cm = (text: string, field: 'm' | 'cm', min?: number, max?: number) => parseDim(text, field, min, max)?.cm ?? null;

describe('zgadywanie jednostki w polu w metrach', () => {
  it('liczba z przecinkiem i mała liczba całkowita to metry', () => {
    expect(cm('2,6', 'm')).toBe(260);
    expect(cm('2.45', 'm')).toBe(245);
    expect(cm('4', 'm')).toBe(400);
    expect(cm('9', 'm')).toBe(900);
  });

  it('liczba całkowita od 10 to centymetry – także 19 (wcześniej 19 m, a 20 już cm)', () => {
    expect(cm('19', 'm')).toBe(19);
    expect(cm('20', 'm')).toBe(20);
    expect(cm('260', 'm')).toBe(260);
    expect(cm('1200', 'm')).toBe(1200);
  });

  it('jednostka wpisana wprost wygrywa', () => {
    expect(cm('19 m', 'm')).toBe(1900);
    expect(cm('245mm', 'm')).toBe(24.5);
    expect(cm('2,5 cm', 'm')).toBe(2.5);
  });

  it('gdy odczyt wypada poza zakres pola, bierze jednostkę, w której wartość się mieści', () => {
    // wysokość ściany 30–1000 cm
    expect(cm('2450', 'm', 30, 1000)).toBe(245); // mm
    expect(cm('26', 'm', 30, 1000)).toBe(26); // nic nie pasuje – zostaje cm, pole pokaże błąd zakresu
    expect(guessUnit('26', 'm', 30, 1000)).toBe('cm');
    // „19” w polu od 20 cm nie staje się 19 m – zostaje 19 cm i błąd zakresu
    expect(cm('19', 'm', 20, 100000)).toBe(19);
    expect(cm('12', 'm', 100, 3000)).toBe(12);
    expect(cm('12,5', 'm', 100, 3000)).toBe(1250);
  });
});

describe('zgadywanie jednostki w polu w centymetrach', () => {
  it('domyślnie centymetry', () => {
    expect(cm('90', 'cm')).toBe(90);
    expect(cm('2,5', 'cm')).toBe(2.5);
  });
  it('„0,9” w polu szerokości drzwi (od 20 cm) to metry', () => {
    expect(cm('0,9', 'cm', 20, 400)).toBe(90);
  });
});

describe('błędne wpisy', () => {
  it('zwraca null', () => {
    expect(parseDim('', 'm')).toBeNull();
    expect(parseDim('abc', 'm')).toBeNull();
    expect(parseDim('2,5,5', 'm')).toBeNull();
  });
});

describe('formatowanie', () => {
  it('pokazuje wartość w jednostce z przecinkiem', () => {
    expect(formatDim(260, 'm')).toBe('2,6');
    expect(formatDim(234.5, 'm')).toBe('2,345');
    expect(formatDim(62.5, 'cm')).toBe('62,5');
    expect(formatDim(245, 'mm')).toBe('2450');
  });
});

describe('duża klawiatura', () => {
  const type = (keys: string[], start = '2,6', unit: 'm' | 'cm' | 'mm' = 'm') => {
    let t = start;
    let fresh = true;
    for (const k of keys) {
      t = pressKey(t, k, fresh, unit);
      fresh = false;
    }
    return t;
  };
  it('pierwsza cyfra zastępuje starą wartość', () => {
    expect(type(['3'])).toBe('3');
    expect(type(['3', ',', '4', '5'])).toBe('3,45');
  });
  it('przecinek na początku daje „0,”, drugi przecinek jest pomijany', () => {
    expect(type([',', '5'])).toBe('0,5');
    expect(type(['1', ',', ',', '2'])).toBe('1,2');
  });
  it('usuwanie: najpierw czyści starą wartość, potem cofa cyfry', () => {
    expect(type(['back'])).toBe('');
    expect(type(['1', '2', 'back'])).toBe('1');
  });
  it('ogranicza cyfry po przecinku i długość, bez zer wiodących', () => {
    expect(type(['1', ',', '2', '3', '4', '5'])).toBe('1,234');
    expect(type(['1', ',', '2', '3'], '', 'cm')).toBe('1,2');
    expect(type(['0', '7'])).toBe('7');
    expect(type(['1', '2', '3', '4', '5', '6', '7', '8'])).toBe('1234567');
    expect(type([','], '', 'mm')).toBe('');
  });
});
