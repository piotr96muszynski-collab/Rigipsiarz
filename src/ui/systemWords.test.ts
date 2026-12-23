import { describe, expect, it } from 'vitest';
import { recommendWalls } from '../calc/recommend';
import { fireWords, heightWords, num, plural, soundWords, systemsCount, thicknessWords, wallPickBuild, wallPickFacts } from './systemWords';

describe('parametry systemów prostymi słowami', () => {
  it('liczby bez zbędnych zer', () => {
    expect(num(3.3)).toBe('3,3');
    expect(num(3.25)).toBe('3,25');
    expect(num(3)).toBe('3');
    expect(num(7.5, 1)).toBe('7,5');
  });
  it('odmiana „system”', () => {
    expect(systemsCount(1)).toBe('1 system');
    expect(systemsCount(3)).toBe('3 systemy');
    expect(systemsCount(12)).toBe('12 systemów');
    expect(systemsCount(22)).toBe('22 systemy');
    expect(systemsCount(191)).toBe('191 systemów');
    expect(plural(114, 'a', 'b', 'c')).toBe('c');
  });
  it('ogień, akustyka, wysokość, grubość', () => {
    expect(fireWords(30)).toBe('ogień 30 min');
    expect(soundWords(39)).toBe('wycisza 39 dB');
    expect(heightWords(330)).toBe('do 3,3 m wys.');
    expect(thicknessWords(75)).toBe('7,5 cm grubości');
    expect(thicknessWords(100)).toBe('10 cm grubości');
  });
  it('wynik doboru ściany: Rigips 3.40.01 na 2,6 m', () => {
    const [p] = recommendWalls({ purpose: 'partition', heightCm: 260, room: 'dry', fire: 0, acoustic: 'any', maker: 'rigips' });
    const facts = wallPickFacts(p);
    expect(facts[0]).toMatch(/^do \d,?\d* m wys\.$/);
    expect(facts.at(-1)).toBe('7,5 cm grubości');
    expect(wallPickBuild(p)).toBe('słupki co 60 cm');
  });
});
