import { useSheetDrag } from './sheetDrag';
import { useEffect, useRef, type ReactNode } from 'react';
import { ceilingSystemById, wallSystemById } from '../catalog/rigips';
import { dist, isNewWall, wallEnds } from '../geometry/geometry';
import type { ProjectCalc } from '../calc/materials';
import type { Project } from '../model/types';
import { useBack } from './back';
import type { Selection, Tool } from './PlanCanvas';
import { planCounts, type Layer } from './planStatus';
import { systemShort } from './WallBatch';
import { fmtNum } from './wallStyle';

/** Co można dodać na planie: narzędzie i warstwa (płyty albo mur, który już stoi) */
export interface AddChoice {
  id: string;
  label: string;
  tool: Tool;
  layer?: Layer;
  pict: ReactNode;
  /** Skrót klawiszowy na komputerze (litera); cyfra = miejsce na liście */
  key?: string;
}

/* Rysunki kafli: ściana z płyt jasna z czarnym obrysem, mur w kolorze cegły/tynku jak na planie */
const plate = (d: string) => (
  <>
    <path d={d} fill="none" stroke="var(--wall-edge)" strokeWidth="7" />
    <path d={d} fill="none" stroke="#e8e4da" strokeWidth="3" />
  </>
);
const brick = (d: string) => (
  <>
    <path d={d} fill="none" stroke="var(--wall-edge)" strokeWidth="12" />
    <path d={d} fill="none" stroke="var(--masonry)" strokeWidth="9" />
  </>
);

export const ADD_CHOICES: AddChoice[] = [
  { id: 'wall', label: 'Ściana z płyt', tool: 'wall', layer: 'new', key: 'w', pict: plate('M6 30h44') },
  { id: 'room', label: 'Pokój z płyt', tool: 'room', layer: 'new', key: 'r', pict: plate('M10 8h36v32H10z') },
  {
    id: 'ceiling',
    label: 'Sufit',
    tool: 'ceiling',
    key: 's',
    pict: (
      <>
        <rect x="8" y="8" width="40" height="32" fill="var(--surface)" stroke="currentColor" strokeWidth="2.5" />
        <path d="M8 19h40M8 30h40M21 8v32M35 8v32" stroke="currentColor" strokeWidth="1.2" />
      </>
    ),
  },
  { id: 'mur', label: 'Mur, który już stoi', tool: 'wall', layer: 'existing', key: 'm', pict: brick('M6 30h44') },
  { id: 'mury', label: 'Pokój z murów', tool: 'room', layer: 'existing', pict: brick('M12 10h32v28H12z') },
  {
    id: 'attic',
    label: 'Poddasze',
    tool: 'attic',
    key: 'p',
    pict: <path d="M6 40V28L28 8l22 20v12z" fill="var(--surface)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />,
  },
  {
    id: 'door',
    label: 'Drzwi',
    tool: 'door',
    key: 'd',
    pict: (
      <>
        <path d="M8 40h8M40 40h8" stroke="currentColor" strokeWidth="5" />
        <path d="M16 40V16a24 24 0 0124 24" fill="none" stroke="currentColor" strokeWidth="2" />
      </>
    ),
  },
  {
    id: 'window',
    label: 'Okno',
    tool: 'window',
    key: 'o',
    pict: (
      <>
        <path d="M4 28h10M42 28h10" stroke="currentColor" strokeWidth="7" />
        <rect x="14" y="24" width="28" height="8" fill="var(--surface)" stroke="currentColor" strokeWidth="2" />
        <path d="M14 28h28" stroke="currentColor" strokeWidth="1.5" />
      </>
    ),
  },
];

/** Wybór z listy „Dodaj”, który odpowiada narzędziu i warstwie (podświetlenie na komputerze) */
export function activeChoice(tool: Tool, layer: Layer): AddChoice | undefined {
  return ADD_CHOICES.find((c) => c.tool === tool && (!c.layer || c.layer === layer));
}

/**
 * Skrót klawiszowy → wybór: litera z listy albo cyfra wg kolejności na pasku (1 = Wybierz, 2 = pierwszy kafel…).
 * 'select' = Wybierz (V albo 1).
 */
export function choiceForKey(key: string): AddChoice | 'select' | undefined {
  const k = key.toLowerCase();
  if (k === 'v' || k === '1') return 'select';
  const n = Number(k);
  if (Number.isInteger(n) && n >= 2 && n <= ADD_CHOICES.length + 1) return ADD_CHOICES[n - 2];
  return ADD_CHOICES.find((c) => c.key === k);
}

/** Skrót pokazywany przy kaflu na komputerze: litera, a gdy jej brak – cyfra */
export const shortcutLabel = (c: AddChoice) => (c.key ?? String(ADD_CHOICES.indexOf(c) + 2)).toUpperCase();

const CloseIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

/** Arkusz „Co dodać?” z dużymi kaflami – jedno dotknięcie wybiera narzędzie i rodzaj ściany */
export function AddSheet({ onPick, onClose }: { onPick: (c: AddChoice) => void; onClose: () => void }) {
  useBack(true, onClose);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus({ preventScroll: true }), []);
  const drag = useSheetDrag({ onDown: onClose, only: '.pl-sheet, .pl-sheet-grab, .pl-sheet-head, .pl-sheet-head *' });
  return (
    <div className="pl-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pl-sheet" role="dialog" aria-label="Co dodać" onKeyDown={(e) => e.key === 'Escape' && onClose()} style={drag.sheetStyle} {...drag.handleProps}>
        <span className="pl-sheet-grab" aria-hidden />
        <header className="pl-sheet-head">
          <h2>Co dodać?</h2>
          <button className="pl-icon" onClick={onClose} aria-label="Zamknij">
            <CloseIcon />
          </button>
        </header>
        <div className="pl-tiles">
          {ADD_CHOICES.map((c, i) => (
            <button key={c.id} ref={i === 0 ? first : undefined} className={`pl-tile pl-tile-${c.id}`} onClick={() => onPick(c)}>
              <svg viewBox="0 0 56 48" aria-hidden>
                {c.pict}
              </svg>
              <span>{c.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Liczniki do paska i listy */
export function countPlan(project: Project) {
  return {
    walls: project.walls.filter(isNewWall).length,
    existing: project.walls.filter((w) => !isNewWall(w)).length,
    ceilings: project.ceilings.length,
    attics: project.attics?.length ?? 0,
  };
}

/** Pasek u dołu planu: co jest na planie i ile m²; dotknięcie wysuwa listę */
export function ListBar({ project, calc, onOpen }: { project: Project; calc: ProjectCalc; onOpen: () => void }) {
  const s = calc.stats;
  const area = s.wallAreaM2 + s.liningAreaM2 + s.ceilingAreaM2 + s.atticAreaM2;
  // pasek można też pociągnąć w górę za kreskę – jak panel
  const drag = useSheetDrag({ onUp: onOpen });
  return (
    <button className="pl-bar" onClick={onOpen} aria-haspopup="dialog" style={drag.sheetStyle} {...drag.handleProps}>
      <span className="pl-grab" aria-hidden />
      <span className="pl-bar-text">{planCounts(countPlan(project))}</span>
      {area > 0 && (
        <span className="pl-bar-num">
          <strong>{fmtNum(area, 1)}</strong> m²
        </span>
      )}
      <svg viewBox="0 0 24 24" aria-hidden>
        <path d="M6 15l6-6 6 6" />
      </svg>
    </button>
  );
}

/** Wysuwana lista elementów planu (telefon) */
export function ListSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useBack(true, onClose);
  const drag = useSheetDrag({ onDown: onClose, only: '.pl-sheet, .pl-sheet-grab, .pl-sheet-head, .pl-sheet-head *' });
  return (
    <div className="pl-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="pl-sheet pl-list-sheet"
        role="dialog"
        aria-label="Co jest na planie"
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
        style={drag.sheetStyle}
        {...drag.handleProps}
      >
        <span className="pl-sheet-grab" aria-hidden />
        <header className="pl-sheet-head">
          <h2>Na planie</h2>
          <button className="pl-icon" onClick={onClose} aria-label="Zamknij listę" autoFocus>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
        </header>
        <div className="pl-list-body">{children}</div>
      </div>
    </div>
  );
}

/**
 * Lista ścian, murów, sufitów i poddaszy z powierzchniami. Dotknięcie wiersza zaznacza element
 * na planie i otwiera jego panel. Używana w wysuwanym panelu (telefon) i w kolumnie obok planu (komputer).
 */
export function PlanList({
  project,
  calc,
  onSelect,
  onShowList,
}: {
  project: Project;
  calc: ProjectCalc;
  onSelect: (s: Selection) => void;
  onShowList: () => void;
}) {
  const s = calc.stats;
  const fresh = project.walls.filter(isNewWall);
  const existing = project.walls.filter((w) => !isNewWall(w));
  const attics = project.attics ?? [];
  const len = (w: Project['walls'][number]) => fmtNum(dist(...wallEnds(project, w)) / 100);
  const openings = (w: Project['walls'][number]) => {
    const d = w.openings.filter((o) => o.kind === 'door').length;
    const o = w.openings.length - d;
    return [d ? `drzwi${d > 1 ? ` ×${d}` : ''}` : '', o ? `okno${o > 1 ? ` ×${o}` : ''}` : ''].filter(Boolean).join(', ');
  };
  const empty = !fresh.length && !existing.length && !project.ceilings.length && !attics.length;
  return (
    <div className="pl-list">
      {empty && <p className="pl-empty">Na planie nic jeszcze nie ma. Dotknij „Dodaj” i wybierz „Ściana z płyt” albo „Pokój z płyt”.</p>}

      {fresh.length > 0 && (
        <Group title="Ściany z płyt" total={s.wallAreaM2} note="jedna strona, bez drzwi i okien">
          {fresh.map((w, i) => (
            <Row
              key={w.id}
              name={`Ściana ${i + 1}`}
              detail={`${len(w)} × ${fmtNum(w.height / 100)} m · ${systemShort(w.systemId, w.boardId)}`}
              extra={openings(w)}
              onClick={() => onSelect({ type: 'wall', id: w.id })}
            />
          ))}
        </Group>
      )}

      {existing.length > 0 && (
        <Group title="Mury, które już stoją" total={s.liningAreaM2 || undefined} note={s.liningAreaM2 ? 'okładziny z płyt' : undefined}>
          {existing.map((w, i) => (
            <Row
              key={w.id}
              name={`Mur ${i + 1}`}
              detail={`${len(w)} m · ${(w.linings ?? []).length ? `okładzina: ${(w.linings ?? []).map((l) => wallSystemById(l.systemId).name).join(', ')}` : 'bez okładziny'}`}
              extra={openings(w)}
              onClick={() => onSelect({ type: 'wall', id: w.id })}
            />
          ))}
          {!s.liningAreaM2 && fresh.length === 0 && (
            <p className="pl-note">Mury nie trafiają do zakupów. Dodaj ścianę z płyt albo dotknij muru i dodaj okładzinę.</p>
          )}
        </Group>
      )}

      {project.ceilings.length > 0 && (
        <Group title="Sufity" total={s.ceilingAreaM2}>
          {project.ceilings.map((c, i) => (
            <Row
              key={c.id}
              name={`Sufit ${i + 1}`}
              detail={`${fmtNum(calc.ceilings.get(c.id)?.areaM2 ?? 0, 1)} m² · ${ceilingSystemById(c.systemId).name}`}
              onClick={() => onSelect({ type: 'ceiling', id: c.id })}
            />
          ))}
        </Group>
      )}

      {attics.length > 0 && (
        <Group title="Poddasza" total={s.atticAreaM2} note="skosy i sufity">
          {attics.map((a, i) => (
            <Row
              key={a.id}
              name={`Poddasze ${i + 1}`}
              detail={`${fmtNum(a.width / 100)} × ${fmtNum(a.length / 100)} m · ${fmtNum(calc.attics.get(a.id)?.areaM2 ?? 0, 1)} m²`}
              onClick={() => onSelect({ type: 'attic', id: a.id })}
            />
          ))}
        </Group>
      )}

      {!empty && (
        <button className="pl-shop" onClick={onShowList}>
          <span>Lista zakupów</span>
          <span className="pl-shop-n">{calc.total.length} poz.</span>
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      )}
    </div>
  );
}

function Group({ title, total, note, children }: { title: string; total?: number; note?: string; children: ReactNode }) {
  return (
    <section className="pl-group">
      <h3>
        <span>{title}</span>
        {total !== undefined && (
          <span className="pl-total">
            <strong>{fmtNum(total, 1)}</strong> m²
          </span>
        )}
      </h3>
      {note && <small className="pl-group-note">{note}</small>}
      <ul>{children}</ul>
    </section>
  );
}

function Row({ name, detail, extra, onClick }: { name: string; detail: string; extra?: string; onClick: () => void }) {
  return (
    <li>
      <button className="pl-row" onClick={onClick}>
        <span className="pl-row-main">
          <strong>{name}</strong>
          <span>
            {detail}
            {extra ? ` · ${extra}` : ''}
          </span>
        </span>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>
    </li>
  );
}

/**
 * Komputer: te same kafle co „Dodaj” na telefonie (te same nazwy, rysunki i kolejność), tylko stale widoczne
 * z lewej strony planu – jedno kliknięcie wybiera, co rysujesz. Przy każdym skrót klawiszowy.
 */
export function ToolPalette({
  tool,
  layer,
  onSelect,
  onPick,
}: {
  tool: Tool;
  layer: Layer;
  onSelect: () => void;
  onPick: (c: AddChoice) => void;
}) {
  const active = tool === 'select' ? undefined : activeChoice(tool, layer);
  return (
    <div className="pl-palette" role="toolbar" aria-label="Co dodać" aria-orientation="vertical">
      <button className={`pl-pal-btn pl-pal-select ${tool === 'select' ? 'on' : ''}`} aria-pressed={tool === 'select'} onClick={onSelect} title="Wybierz i zmieniaj (V)">
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M6 3l12 9-5.5 1L15 20l-2.5 1-2.5-7L6 18z" />
        </svg>
        <span>Wybierz</span>
        <kbd>V</kbd>
      </button>
      <p className="pl-pal-head">Dodaj</p>
      {ADD_CHOICES.map((c) => (
        <button
          key={c.id}
          className={`pl-pal-btn pl-pal-${c.id} ${active?.id === c.id ? 'on' : ''}`}
          aria-pressed={active?.id === c.id}
          onClick={() => onPick(c)}
          title={`${c.label} (${shortcutLabel(c)})`}
        >
          <svg viewBox="0 0 56 48" aria-hidden className="pl-pal-pict">
            {c.pict}
          </svg>
          <span>{c.label}</span>
          <kbd>{shortcutLabel(c)}</kbd>
        </button>
      ))}
    </div>
  );
}
