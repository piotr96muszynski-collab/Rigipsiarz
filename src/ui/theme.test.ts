import { describe, expect, it } from 'vitest';
import { parseThemePref, resolveTheme } from './theme';

describe('wygląd aplikacji (jasny / ciemny)', () => {
  it('bez zapisanego wyboru aplikacja jest jasna, także na telefonie w trybie ciemnym', () => {
    expect(parseThemePref(null)).toBe('light');
    expect(parseThemePref('')).toBe('light');
    expect(parseThemePref('cokolwiek')).toBe('light');
    expect(resolveTheme(parseThemePref(null), true)).toBe('light');
  });

  it('pamięta wybór ciemnego i „jak w telefonie”', () => {
    expect(parseThemePref('dark')).toBe('dark');
    expect(parseThemePref('auto')).toBe('auto');
  });

  it('„jak w telefonie” idzie za ustawieniem telefonu, a jasny i ciemny nie', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
