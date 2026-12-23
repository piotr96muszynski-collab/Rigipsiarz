import type { Tab } from './stages';

/**
 * Powrót do otwartego projektu po odświeżeniu strony albo po tym, jak telefon uśpił kartę.
 * Pamiętamy w sessionStorage (tylko ta karta): projekt i zakładkę. Zamknięcie projektu czyści wpis,
 * więc nowe uruchomienie aplikacji zaczyna się od listy projektów.
 */
const KEY = 'rigipsiarz.resume';
const TABS: Tab[] = ['plan', 'list', 'joints', '3d', 'drawings', 'settings'];

export interface Resume {
  id: string;
  tab?: Tab;
}

export function parseResume(raw: string | null | undefined): Resume | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Resume>;
    if (typeof v?.id !== 'string' || !v.id) return null;
    return { id: v.id, tab: TABS.includes(v.tab as Tab) ? v.tab : undefined };
  } catch {
    return null;
  }
}

export function loadResume(): Resume | null {
  try {
    return parseResume(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveResume(r: Resume | null) {
  try {
    if (r) sessionStorage.setItem(KEY, JSON.stringify(r));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* tryb prywatny – trudno */
  }
}
