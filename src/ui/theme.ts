/**
 * Wygląd aplikacji: jasny (domyślny – najlepiej czytelny w słońcu), ciemny albo jak w telefonie.
 * Aplikacja nie przechodzi sama w tryb ciemny tylko dlatego, że telefon go używa – trzeba to wybrać.
 */
export type ThemePref = 'light' | 'dark' | 'auto';

export const THEME_KEY = 'rigipsiarz.theme';
export const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: 'light', label: 'Jasny' },
  { value: 'dark', label: 'Ciemny' },
  { value: 'auto', label: 'Jak w telefonie' },
];

/** Zapisany wybór; nieznana albo brakująca wartość = jasny */
export function parseThemePref(raw: string | null | undefined): ThemePref {
  return raw === 'dark' || raw === 'auto' ? raw : 'light';
}

/** Motyw, który faktycznie widać */
export function resolveTheme(pref: ThemePref, systemDark: boolean): 'light' | 'dark' {
  if (pref === 'auto') return systemDark ? 'dark' : 'light';
  return pref;
}

export function themePref(): ThemePref {
  try {
    return parseThemePref(localStorage.getItem(THEME_KEY));
  } catch {
    return 'light';
  }
}

let unwatch: (() => void) | undefined;

/** Ustawia motyw na stronie; przy „jak w telefonie” śledzi zmianę ustawienia telefonu */
export function applyTheme(pref: ThemePref) {
  unwatch?.();
  unwatch = undefined;
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : undefined;
  const set = () => (document.documentElement.dataset.theme = resolveTheme(pref, !!mq?.matches));
  set();
  if (pref === 'auto' && mq) {
    mq.addEventListener('change', set);
    unwatch = () => mq.removeEventListener('change', set);
  }
}

export function setThemePref(pref: ThemePref) {
  try {
    localStorage.setItem(THEME_KEY, pref);
  } catch {
    // brak dostępu do pamięci przeglądarki – motyw działa do zamknięcia aplikacji
  }
  applyTheme(pref);
}
