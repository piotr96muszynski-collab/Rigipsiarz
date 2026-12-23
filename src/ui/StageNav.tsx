import type { Stage, StageId, StageView, Tab } from './stages';

/** Ikony nawigacji projektu (ścieżki SVG 24×24, obrys) */
export const STAGE_ICONS: Record<StageId, string> = {
  wymiary: 'M4 4h16v16H4zM4 11h8v9M12 4v3',
  materialy: 'M3 4h2.5l2.2 11h10.6L20 7H7M9.5 20a1 1 0 100-2 1 1 0 000 2zM17 20a1 1 0 100-2 1 1 0 000 2z',
  montaz: 'M5 4v16M5 4h14M5 20h14M19 4v16M9 4v16M14 4v16',
};
export const SETTINGS_ICON =
  'M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z';
export const BACK_ICON = 'M15 5l-7 7 7 7';

export function NavIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Trzy części projektu: dolny pasek na telefonie, zakładki w górnym pasku na komputerze */
export function StageBar({
  stages,
  active,
  onSelect,
  className = '',
}: {
  stages: Stage[];
  active: StageId | undefined;
  onSelect: (id: StageId) => void;
  className?: string;
}) {
  return (
    <nav className={`stage-bar ${className}`} aria-label="Części projektu">
      {stages.map((s) => (
        <button
          key={s.id}
          className={`stage-btn ${active === s.id ? 'on' : ''}`}
          aria-current={active === s.id ? 'page' : undefined}
          onClick={() => onSelect(s.id)}
        >
          <span className="stage-ico">
            <NavIcon d={STAGE_ICONS[s.id]} />
          </span>
          <span className="stage-label">{s.label}</span>
        </button>
      ))}
    </nav>
  );
}

/** Przełącznik dwóch widoków bieżącego etapu */
export function ViewSwitch({ views, active, onSelect }: { views: StageView[]; active: Tab; onSelect: (id: Tab) => void }) {
  return (
    <div className="view-switch" role="tablist" aria-label="Widok etapu">
      {views.map((v) => (
        <button key={v.id} role="tab" aria-selected={active === v.id} className={active === v.id ? 'on' : ''} onClick={() => onSelect(v.id)}>
          {v.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Komputer: ciemny pasek z lewej (Plan / Zakupy / Montaż, na dole Ustawienia) – jak w makiecie.
 * Etap zaznacza żółta kreska i pogrubiony napis, nie sam kolor.
 */
export function StageRail({
  stages,
  active,
  onSelect,
  settingsOn,
  onSettings,
}: {
  stages: Stage[];
  active: StageId | undefined;
  onSelect: (id: StageId) => void;
  settingsOn: boolean;
  onSettings: () => void;
}) {
  return (
    <nav className="stage-rail" aria-label="Części projektu">
      <span className="rail-logo" aria-hidden>
        <svg viewBox="0 0 40 40">
          <rect x="1.5" y="1.5" width="37" height="37" rx="5" />
          <path d="M14 2v36M26 2v36" />
        </svg>
      </span>
      {stages.map((s) => {
        const on = !settingsOn && active === s.id;
        return (
          <button key={s.id} className={`rail-btn ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => onSelect(s.id)}>
            <NavIcon d={STAGE_ICONS[s.id]} />
            <span>{s.label}</span>
          </button>
        );
      })}
      <span className="rail-gap" />
      <button className={`rail-btn ${settingsOn ? 'on' : ''}`} aria-current={settingsOn ? 'page' : undefined} aria-label="Ustawienia projektu" onClick={onSettings}>
        <NavIcon d={SETTINGS_ICON} />
        <span>Ustawienia</span>
      </button>
    </nav>
  );
}
