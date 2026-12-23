import { describe, expect, it } from 'vitest';
import { activeChoice, ADD_CHOICES, choiceForKey, shortcutLabel } from './PlanAdd';

describe('kafle „Dodaj” – te same na telefonie i komputerze', () => {
  it('skróty: litery i cyfry po kolei, V i 1 = Wybierz', () => {
    expect(choiceForKey('v')).toBe('select');
    expect(choiceForKey('1')).toBe('select');
    expect(choiceForKey('W')).toMatchObject({ label: 'Ściana z płyt', tool: 'wall', layer: 'new' });
    expect(choiceForKey('m')).toMatchObject({ label: 'Mur, który już stoi', tool: 'wall', layer: 'existing' });
    expect(choiceForKey('2')).toBe(ADD_CHOICES[0]);
    expect(choiceForKey(String(ADD_CHOICES.length + 1))).toBe(ADD_CHOICES[ADD_CHOICES.length - 1]);
    expect(choiceForKey('x')).toBeUndefined();
    expect(choiceForKey('0')).toBeUndefined();
  });

  it('każdy kafel ma skrót, litery się nie powtarzają', () => {
    const labels = ADD_CHOICES.map(shortcutLabel);
    expect(new Set(labels).size).toBe(labels.length);
    for (const c of ADD_CHOICES) expect(choiceForKey(shortcutLabel(c))).toBe(c);
  });

  it('podświetlenie: narzędzie + warstwa wskazują jeden kafel', () => {
    expect(activeChoice('wall', 'existing')?.id).toBe('mur');
    expect(activeChoice('room', 'new')?.id).toBe('room');
    expect(activeChoice('room', 'existing')?.id).toBe('mury');
    expect(activeChoice('door', 'existing')?.id).toBe('door');
  });
});
