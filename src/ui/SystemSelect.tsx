import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  CEILING_KIND_LABEL,
  MAKER_LABEL,
  WALL_CATEGORY_LABEL,
  allCeilingSystems,
  allWallSystems,
  boardById,
  ceilingMaxSpan,
  ceilingSystemById,
  isLiningSystem,
  wallSystemById,
  type CeilingKind,
  type CeilingSystem,
  type Maker,
  type WallCategory,
  type WallSystem,
} from '../catalog/rigips';
import {
  isAtticSystem,
  makerOf,
  recommendAttics,
  recommendCeilings,
  recommendWalls,
  featureNeeds,
  profileWidths,
  type WallFeature,
  wallPurposeOf,
  type CeilingMount,
  type CeilingPick,
  type FireNeed,
  type Room,
  type WallPick,
  type WallPurpose,
} from '../calc/recommend';
import { ATTIC_FRAME_KIND_LABEL, atticFrameKind, type AtticFrameKind } from '../calc/attic';
import { atticSystemShort } from '../catalog/systemLabel';
import { DimInput } from './DimInput';
import { useBack } from './back';
import { useMakerPref } from './prefs';
import { makerOfPref } from '../calc/quickChoice';
import { ceilingPickFacts, fireWords, soundWords, systemsCount, wallPickBuild, wallPickFacts } from './systemWords';
import './systems.css';

interface Props {
  id: string;
  value: string;
  onChange: (id: string) => void;
  /** Tytuł okna wyboru */
  label?: string;
  /** Własny napis na przycisku zamiast nazwy wybranego systemu (np. „Wszystkie systemy i dobór”) */
  buttonLabel?: ReactNode;
}

/** Wiersz listy „Wszystkie” */
interface Row {
  id: string;
  name: string;
  group: string;
  /** Kody producenta (system i odmiany) – do wyszukiwania i podpisu */
  codes: string[];
  basic: boolean;
  custom: boolean;
  approx: boolean;
  maker: Maker;
  /** Cechy prostymi słowami pod nazwą */
  facts: string;
  /** Krótki opis na przycisku wyboru (brak = nazwa) */
  short?: string;
}

const uniq = <T,>(a: T[]) => [...new Set(a)];
export const fold = (t: string) =>
  t
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l');

/** Najwyższa klasa EI i najlepsza akustyka spośród odmian z karty */
function bestOf(s: WallSystem | CeilingSystem): { fire?: number; ra1?: number } {
  const v = s.variants ?? [];
  const fire = Math.max(0, ...v.map((x) => x.fire ?? 0));
  const ra1 = Math.max(0, ...v.map((x) => x.ra1 ?? 0));
  return { fire: fire || undefined, ra1: ra1 || undefined };
}

function rowOf(s: WallSystem | CeilingSystem, group: string): Row {
  const codes = uniq([s.code, ...(s.variants ?? []).map((v) => v.code)].filter((c): c is string => !!c));
  const best = bestOf(s);
  const maker = makerOf(s);
  return {
    id: s.id,
    name: s.name,
    group: s.custom ? 'Systemy własne' : group,
    codes,
    basic: !!s.basic,
    custom: !!s.custom,
    approx: !!s.source.approx,
    maker,
    facts: [
      s.custom ? '' : MAKER_LABEL[maker] + (codes[0] ? ` ${codes[0]}${codes.length > 1 ? ` +${codes.length - 1}` : ''}` : ''),
      best.fire && `${fireWords(best.fire)}${(s.variants?.length ?? 0) > 1 ? ' (najlepsza odmiana)' : ''}`,
      best.ra1 && soundWords(best.ra1),
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/**
 * Znacznik pochodzenia danych: karta producenta albo wartości orientacyjne.
 * `quiet` – bez znacznika „z karty” (w listach prawie każdy system jest z karty, więc oznaczamy tylko wyjątki).
 */
export function SourceBadge({ approx, custom, quiet }: { approx?: boolean; custom?: boolean; quiet?: boolean }) {
  if (custom) return <span className="sys-badge own">własny</span>;
  if (quiet && !approx) return null;
  return approx ? (
    <span className="sys-badge approx" title="Brak karty producenta – wartości orientacyjne">
      szacunek
    </span>
  ) : (
    <span className="sys-badge card" title="Wartości z karty systemu producenta">
      z karty
    </span>
  );
}

// ---------------------------------------------------------------------------
// Klocki: ikony, przekroje, wybór jednej opcji, pigułki
// ---------------------------------------------------------------------------

const ICON = {
  close: 'M6 6l12 12M18 6L6 18',
  chevD: 'M6 9l6 6 6-6',
  chevU: 'M6 15l6-6 6 6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  search: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4',
};
function Ico({ d, size = 22 }: { d: keyof typeof ICON; size?: number }) {
  return (
    <svg className="sys2-ico" aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d={ICON[d]} />
    </svg>
  );
}

/** Przekroje rysowane jak w makiecie: mur, płyty, profile */
const PIC: Record<string, ReactNode> = {
  partition: (
    <>
      <rect x="6" y="6" width="6" height="36" className="p-board" />
      <rect x="44" y="6" width="6" height="36" className="p-board" />
      <path d="M12 12h32M12 36h32M18 12v24" className="p-steel" />
    </>
  ),
  installation: (
    <>
      <rect x="2" y="6" width="6" height="36" className="p-board" />
      <rect x="48" y="6" width="6" height="36" className="p-board" />
      <path d="M8 12h10M8 36h10M38 12h10M38 36h10" className="p-steel" />
      <circle cx="28" cy="24" r="7" className="p-pipe" />
    </>
  ),
  lining: (
    <>
      <rect x="2" y="4" width="16" height="40" className="p-wall" />
      <rect x="40" y="6" width="6" height="36" className="p-board" />
      <path d="M24 12h16M24 36h16M24 12v24" className="p-steel" />
    </>
  ),
  shaft: (
    <>
      <path d="M2 4h52v12H16v28H2z" className="p-wall" />
      <circle cx="30" cy="28" r="7" className="p-pipe" />
      <path d="M46 16v26H16" className="p-boardline" />
    </>
  ),
  suspended: (
    <>
      <rect x="2" y="3" width="52" height="8" className="p-wall" />
      <path d="M14 11v20M42 11v20" className="p-hanger" />
      <path d="M6 31h44" className="p-steel" />
      <rect x="4" y="35" width="48" height="5" className="p-board" />
    </>
  ),
  direct: (
    <>
      <rect x="2" y="3" width="52" height="16" className="p-wall" />
      <path d="M6 23h44" className="p-steel" />
      <rect x="4" y="26" width="48" height="5" className="p-board" />
    </>
  ),
  span: (
    <>
      <rect x="2" y="8" width="8" height="36" className="p-wall" />
      <rect x="46" y="8" width="8" height="36" className="p-wall" />
      <path d="M10 16h36" className="p-steel" />
      <rect x="10" y="19" width="36" height="5" className="p-board" />
    </>
  ),
  attic: (
    <>
      <path d="M2 44L28 6l26 38" className="p-roof" />
      <path d="M10 40L28 14l18 26" className="p-boardline" />
    </>
  ),
};

interface BigOption<T> {
  value: T;
  label: string;
  hint: string;
  pic: keyof typeof PIC;
}

/** Duże karty wyboru jednej opcji z przekrojem (jak „Jaka to ściana?” w makiecie) */
function BigChoice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: BigOption<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="sys2-big" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => onChange(o.value)}>
            <svg className="sys2-pic" viewBox="0 0 56 48" aria-hidden>
              {PIC[o.pic]}
            </svg>
            <span className="sys2-big-text">
              <strong>{o.label}</strong>
              <small>{o.hint}</small>
            </span>
            <span className="sys2-radio" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}

interface ChipOption<T> {
  value: T;
  label: string;
  hint?: string;
}

/** Pigułki jednego wyboru */
function Chips<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: ChipOption<T>[]; onChange: (v: T) => void }) {
  return (
    <div className="sys2-chips" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? 'on' : ''} title={o.hint} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Pigułki wielokrotnego wyboru (z ptaszkiem) */
function Toggles<T extends string>({ label, value, options, onToggle }: { label: string; value: Set<T>; options: ChipOption<T>[]; onToggle: (v: T) => void }) {
  return (
    <div className="sys2-chips" role="group" aria-label={label}>
      {options.map((o) => {
        const on = value.has(o.value);
        return (
          <button key={o.value} type="button" aria-pressed={on} className={on ? 'on' : ''} title={o.hint} onClick={() => onToggle(o.value)}>
            {on && <Ico d="check" size={18} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Jedno pytanie doboru: tytuł i odpowiedzi */
function Ask({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <section className="sys2-ask">
      <h3>
        {label}
        {note && <small> {note}</small>}
      </h3>
      {children}
    </section>
  );
}

/** Zwinięte pytania dodatkowe; w nagłówku to, co już wybrano */
function More({ summary, children }: { summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`sys2-more ${open ? 'open' : ''}`}>
      <button type="button" className="sys2-more-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Ico d="sliders" />
        <span>
          <strong>Więcej pytań</strong>
          <small>{summary}</small>
        </span>
        <Ico d={open ? 'chevU' : 'chevD'} />
      </button>
      {open && <div className="sys2-more-body">{children}</div>}
    </section>
  );
}

type MakerFilter = Maker | 'all';

/**
 * Producent w doborze: na start ten, na którego materiałach pracuje użytkownik (zapamiętany na ekranie
 * startowym), dopóki sam go nie zmieni. „Nie wiem” = Rigips, jak na ekranie startowym (najczęstszy w sklepach).
 */
function useWizardMaker(rows: Row[]): [MakerFilter, (m: MakerFilter) => void] {
  const [pref] = useMakerPref();
  const [picked, setPicked] = useState<MakerFilter | null>(null);
  const want = pref ? makerOfPref(pref) : undefined;
  const fromPref = want && rows.some((r) => r.maker === want) ? want : 'all';
  return [picked ?? fromPref, setPicked];
}

function makerOptions(rows: Row[]): ChipOption<MakerFilter>[] {
  const makers = uniq(rows.filter((r) => !r.custom).map((r) => r.maker));
  return [{ value: 'all' as MakerFilter, label: 'Wszyscy' }, ...makers.map((m) => ({ value: m as MakerFilter, label: MAKER_LABEL[m] }))];
}

// ---------------------------------------------------------------------------
// Wyniki doboru
// ---------------------------------------------------------------------------

interface Result {
  key: string;
  id: string;
  name: string;
  boardId: string;
  innerBoardId?: string;
  /** Najważniejsze cechy prostymi słowami */
  facts: string[];
  /** Druga linia: konstrukcja, producent, numer karty */
  sub: string;
  approx: boolean;
  onPick: () => void;
}

/** Kolorowy znaczek płyty jak na budowie: szara GKB, zielona GKBI, różowa GKF */
export function BoardTag({ id }: { id: string }) {
  const b = boardById(id);
  return (
    <span className="sys2-board" title={b.name}>
      <span className="sys2-swatch" style={{ background: b.color }} aria-hidden />
      {b.short}
    </span>
  );
}

const FIRST = 3;
const STEP = 10;

/** Wyniki doboru: trzy pierwsze (pierwsza – polecana), kolejne po 10 */
function Results({ rows, value, empty }: { rows: Result[]; value: string; empty: string }) {
  const [shown, setShown] = useState(FIRST);
  const bar = useRef<HTMLButtonElement>(null);
  const list = rows.slice(0, shown);
  const left = rows.length - list.length;
  return (
    <>
      {/* przyklejony u dołu, dopóki wyniki są pod pytaniami (telefon) – stuknięcie przewija do wyników */}
      <button type="button" ref={bar} className="sys2-bar" onClick={() => bar.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
        <strong>{rows.length ? `Pasuje: ${systemsCount(rows.length)}` : 'Nic nie pasuje'}</strong>
        {rows.length > 0 && <small>najprostsze na górze</small>}
        <Ico d="chevD" />
      </button>
      {!rows.length && <p className="sys2-empty">{empty}</p>}
      <div className="sys2-results" role="list">
        {list.map((r, i) => {
          const on = r.id === value;
          return (
            <button key={r.key} type="button" role="listitem" className={`sys2-result ${on ? 'on' : ''}`} aria-current={on || undefined} onClick={r.onPick}>
              {i === 0 && <span className="sys2-tag">Polecana</span>}
              <span className="sys2-result-name">
                {r.name} <SourceBadge approx={r.approx} quiet />
              </span>
              <span className="sys2-facts">
                <BoardTag id={r.boardId} />
                {r.innerBoardId && r.innerBoardId !== r.boardId && <BoardTag id={r.innerBoardId} />}
                {r.facts.map((f) => (
                  <span key={f} className="sys2-fact">
                    {f}
                  </span>
                ))}
              </span>
              {r.sub && <small className="sys2-result-sub">{r.sub}</small>}
              {on && (
                <span className="sys2-now">
                  <Ico d="check" size={18} /> wybrany teraz
                </span>
              )}
            </button>
          );
        })}
      </div>
      {left > 0 && (
        <button type="button" className="sys2-next" onClick={() => setShown(shown + STEP)}>
          Pokaż {Math.min(STEP, left)} kolejnych <small>(zostało {left})</small>
        </button>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Lista „Wszystkie”
// ---------------------------------------------------------------------------

/** Lista systemów: podstawowe od razu, pozostałe po rozwinięciu albo przez wyszukiwarkę */
function SystemList({ rows, value, onPick }: { rows: Row[]; value: string; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [maker, setMaker] = useState<MakerFilter>('all');
  const current = rows.find((r) => r.id === value);
  const [rest, setRest] = useState(!!current && !current.basic && !current.custom);
  const makers = useMemo(() => makerOptions(rows), [rows]);
  const q = fold(query.trim());
  const match = (r: Row) => (maker === 'all' || r.maker === maker || r.custom) && (!q || fold(`${r.name} ${r.codes.join(' ')} ${r.group} ${MAKER_LABEL[r.maker]}`).includes(q));
  const filtered = rows.filter(match);
  const basic = filtered.filter((r) => r.basic || r.custom);
  const other = filtered.filter((r) => !r.basic && !r.custom);
  const section = (list: Row[]) => {
    let last: string | undefined;
    return list.map((r) => {
      const head = r.group !== last ? r.group : null;
      last = r.group;
      const on = r.id === value;
      return (
        <div key={r.id} role="presentation">
          {head && <div className="sys2-group">{head}</div>}
          <button type="button" role="option" aria-selected={on} className={`sys2-row ${on ? 'on' : ''}`} onClick={() => onPick(r.id)}>
            <span>
              <span className="sys2-row-name">
                {r.name} <SourceBadge approx={r.approx} custom={r.custom} quiet />
              </span>
              {r.facts && <small>{r.facts}</small>}
            </span>
            {on && <Ico d="check" />}
          </button>
        </div>
      );
    });
  };
  return (
    <>
      <div className="sys2-filter">
        <label className="sys2-search">
          <Ico d="search" />
          <input type="search" placeholder="Szukaj: nazwa, płyta, numer (np. 3.40.05)" aria-label="Szukaj systemu" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {makers.length > 2 && <Chips label="Producent" value={maker} options={makers} onChange={setMaker} />}
      </div>
      {q || maker !== 'all' ? (
        filtered.length ? (
          <>
            <div className="sys2-count">{systemsCount(filtered.length)}</div>
            {section(filtered)}
          </>
        ) : (
          <p className="sys2-empty">Brak systemu pasującego do „{query}”.</p>
        )
      ) : (
        <>
          <h3 className="sys2-part">Najczęściej używane</h3>
          {section(basic)}
          {other.length > 0 && (
            <button type="button" className="sys2-part sys2-toggle" aria-expanded={rest} onClick={() => setRest(!rest)}>
              <span>Pozostałe ({other.length})</span>
              <Ico d={rest ? 'chevU' : 'chevD'} />
            </button>
          )}
          {rest && section(other)}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Okno wyboru: „Dobierz” i „Wszystkie”
// ---------------------------------------------------------------------------

function SystemSheet({
  label,
  rows,
  value,
  onPick,
  onClose,
  wizard,
}: {
  label: string;
  rows: Row[];
  value: string;
  onPick: (id: string) => void;
  onClose: () => void;
  wizard: ReactNode;
}) {
  const titleId = useId();
  const [tab, setTab] = useState<'wizard' | 'list'>('wizard');
  const list = useRef<HTMLDivElement>(null);
  const current = rows.find((r) => r.id === value);
  useBack(true, onClose);
  // druga zakładka zaczyna się od góry, a nie w miejscu przewinięcia pierwszej
  useEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [tab]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return createPortal(
    <div
      className="sys2-backdrop"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="sys2-sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()}>
        <header className="sys2-head">
          <h2 id={titleId}>{label}</h2>
          <button type="button" className="sys2-close" onClick={onClose} aria-label="Zamknij">
            <Ico d="close" size={26} />
          </button>
        </header>
        <div className="sys2-tabs" role="tablist" aria-label="Sposób wyboru">
          <button type="button" role="tab" aria-selected={tab === 'wizard'} className={tab === 'wizard' ? 'on' : ''} onClick={() => setTab('wizard')}>
            Dobierz
          </button>
          <button type="button" role="tab" aria-selected={tab === 'list'} className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>
            Wszystkie <small>{rows.length}</small>
          </button>
        </div>
        <div ref={list} className="sys2-body" role={tab === 'list' ? 'listbox' : undefined} aria-labelledby={titleId}>
          {current && (
            <p className="sys2-current">
              Teraz: <strong>{current.short ?? current.name}</strong>
            </p>
          )}
          {tab === 'wizard' ? wizard : <SystemList rows={rows} value={value} onPick={onPick} />}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function SystemButton({
  id,
  label,
  rows,
  value,
  onChange,
  wizard,
  buttonLabel,
}: Props & { label: string; rows: Row[]; wizard: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const current = rows.find((r) => r.id === value);
  const close = () => {
    setOpen(false);
    btn.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button ref={btn} id={id} type="button" className={buttonLabel ? 'picker-btn custom' : 'picker-btn'} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {buttonLabel ?? <span className="picker-value">{current?.short ?? current?.name ?? 'Wybierz…'}</span>}
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M7 10l5 5 5-5" />
        </svg>
      </button>
      {open && (
        <SystemSheet
          label={label}
          rows={rows}
          value={value}
          onClose={close}
          onPick={(v) => {
            close();
            if (v !== value) onChange(v);
          }}
          wizard={wizard(close)}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Ściany i okładziny
// ---------------------------------------------------------------------------

interface WallSelectProps extends Props {
  /** Wysokość ściany, cm – wstępnie wypełnia pytanie o wysokość */
  heightCm?: number;
  /** Ściana ma drzwi – zaznacza „Będą drzwi” (polecane od CW 75) */
  hasDoors?: boolean;
  /** Wybór z doboru: system razem z płytą, rozstawem i słupkami z karty (brak = sam system przez onChange) */
  onPick?: (pick: WallPick) => void;
}

const PURPOSE_OPTIONS: BigOption<WallPurpose>[] = [
  { value: 'partition', label: 'Ścianka działowa', hint: 'nowa ściana między pokojami', pic: 'partition' },
  { value: 'installation', label: 'Ściana z rurami w środku', hint: 'instalacyjna, np. za stelażem WC', pic: 'installation' },
  { value: 'lining', label: 'Płyta na istniejącą ścianę', hint: 'okładzina muru: na klej, profile lub łączniki', pic: 'lining' },
  { value: 'shaft', label: 'Obudowa pionu lub rur', hint: 'szacht: płyty z jednej strony, przy murze', pic: 'shaft' },
];

/** Potrzeby zaznaczane w doborze ściany (wielokrotny wybór); „doors” nie jest cechą karty, tylko kolejnością */
type WallNeed = WallFeature | 'doors';
const WALL_NEEDS: (ChipOption<WallNeed> & { only?: WallPurpose })[] = [
  { value: 'doors', label: 'Będą drzwi', hint: 'pod drzwi polecamy profil CW 75 lub szerszy', only: 'partition' },
  { value: 'humid', label: 'Łazienka, kuchnia', hint: 'płyta impregnowana (zielona)' },
  { value: 'wet', label: 'Prysznic, strefa mokra', hint: 'płyta do stref mokrych' },
  { value: 'fire', label: 'Odporna na ogień', hint: 'klasa EI 30 lub wyższa w karcie systemu' },
  { value: 'acoustic', label: 'Lepiej wycisza', hint: 'RA1 co najmniej 45 dB w karcie systemu', only: 'partition' },
  { value: 'hang', label: 'Szafki bez kołków', hint: 'płyta o podwyższonej twardości' },
];

const LAYER_OPTIONS: ChipOption<0 | 1 | 2>[] = [
  { value: 0, label: 'Obojętnie' },
  { value: 1, label: '1 płyta' },
  { value: 2, label: '2 płyty' },
];

function WallWizard({
  value,
  heightCm,
  hasDoors,
  liningOnly,
  rows,
  onPick,
}: {
  value: string;
  heightCm?: number;
  hasDoors?: boolean;
  liningOnly?: boolean;
  rows: Row[];
  onPick: (pick: WallPick) => void;
}) {
  const current = wallSystemById(value);
  const [purpose, setPurpose] = useState<WallPurpose>(liningOnly ? 'lining' : wallPurposeOf(current));
  const [height, setHeight] = useState(heightCm ?? 260);
  const [profile, setProfile] = useState(0);
  const [layers, setLayers] = useState<0 | 1 | 2>(0);
  const [needs, setNeeds] = useState<Set<WallNeed>>(new Set(hasDoors ? ['doors'] : []));
  const [maker, setMaker] = useWizardMaker(rows);
  const makers = useMemo(() => makerOptions(rows), [rows]);
  const widths = useMemo(() => (liningOnly ? [] : profileWidths(purpose)), [purpose, liningOnly]);
  const profileOptions: ChipOption<number>[] = [{ value: 0, label: 'Obojętnie' }, ...widths.map((w) => ({ value: w, label: `CW ${w}` }))];
  const width = widths.includes(profile) ? profile : 0;
  const needOptions = WALL_NEEDS.filter((o) => !o.only || o.only === purpose);
  const active = [...needs].filter((f) => needOptions.some((o) => o.value === f));
  const toggle = (id: WallNeed) => {
    const next = new Set(needs);
    if (next.has(id)) next.delete(id);
    else {
      next.add(id);
      // łazienka i strefa mokra to jedno pytanie o płytę – zostaje ostatnio zaznaczone
      if (id === 'wet') next.delete('humid');
      if (id === 'humid') next.delete('wet');
    }
    setNeeds(next);
  };
  const picks = recommendWalls({
    purpose,
    heightCm: height,
    ...featureNeeds(active.filter((f): f is WallFeature => f !== 'doors')),
    doors: active.includes('doors'),
    profile: width || undefined,
    layers: layers || undefined,
    liningOnly,
    maker: maker === 'all' ? undefined : maker,
  });
  const summary = [width ? `CW ${width}` : '', layers ? `${layers} ${layers === 1 ? 'płyta' : 'płyty'} z każdej strony` : '', maker !== 'all' ? MAKER_LABEL[maker] : ''].filter(Boolean).join(' · ');
  return (
    <>
      <div className="sys2-wizard">
        {!liningOnly && (
          <Ask label="Co budujesz?">
            <BigChoice label="Co budujesz?" value={purpose} options={PURPOSE_OPTIONS} onChange={setPurpose} />
          </Ask>
        )}
        <Ask label="Jak wysoka?">
          <div className="sys2-dim">
            <DimInput label="Wysokość ściany" unit="m" value={height} min={30} max={1600} onChange={setHeight} />
          </div>
        </Ask>
        <Ask label="Czego potrzebujesz?" note="(możesz kilka albo nic)">
          <Toggles label="Czego potrzebujesz?" value={new Set(active)} options={needOptions} onToggle={toggle} />
        </Ask>
        <More summary={summary || 'grubość profilu, ile płyt, producent'}>
          {widths.length > 0 && (
            <Ask label="Profil (grubość rusztu)">
              <Chips label="Profil" value={width} options={profileOptions} onChange={setProfile} />
            </Ask>
          )}
          <Ask label="Ile warstw płyt z każdej strony">
            <Chips label="Ile warstw płyt" value={layers} options={LAYER_OPTIONS} onChange={setLayers} />
          </Ask>
          {makers.length > 2 && (
            <Ask label="Producent">
              <Chips label="Producent" value={maker} options={makers} onChange={setMaker} />
            </Ask>
          )}
        </More>
      </div>
      <Results
        key={`${purpose}|${height}|${active.join()}|${width}|${layers}|${maker}`}
        value={value}
        empty="Żaden system z kart producentów nie spełnia wszystkich zaznaczeń. Odznacz coś albo zmniejsz wysokość."
        rows={picks.map((p) => ({
          key: p.system.id,
          id: p.system.id,
          name: p.system.name,
          boardId: p.boardId,
          innerBoardId: p.innerBoardId,
          facts: wallPickFacts(p),
          sub: [wallPickBuild(p), `${MAKER_LABEL[makerOf(p.system)]}${p.variant?.code ? ` ${p.variant.code}` : ''}`].filter(Boolean).join(' · '),
          approx: p.approx,
          onPick: () => onPick(p),
        }))}
      />
      <p className="sys2-note">
        Wysokość, ogień (EI) i wyciszenie (RA1) pochodzą z kart producentów. System oznaczony „szacunek” nie ma karty – odpada, gdy zaznaczysz
        ogień albo wyciszenie.
      </p>
    </>
  );
}

function wallRows(systems: WallSystem[]): Row[] {
  const cats = Object.keys(WALL_CATEGORY_LABEL) as WallCategory[];
  return [
    ...cats.flatMap((c) => systems.filter((s) => s.category === c && !s.custom).map((s) => rowOf(s, WALL_CATEGORY_LABEL[c]))),
    ...systems.filter((s) => s.custom).map((s) => rowOf(s, 'Systemy własne')),
  ];
}

/** Wybór systemu ściany: dobór po wymaganiach albo lista wszystkich (wyszukiwarka, producent) */
export function WallSystemSelect({ id, value, onChange, label = 'System ściany', heightCm, hasDoors, onPick, buttonLabel }: WallSelectProps) {
  const rows = wallRows(allWallSystems());
  return (
    <SystemButton
      buttonLabel={buttonLabel}
      id={id}
      label={label}
      rows={rows}
      value={wallSystemById(value).id}
      onChange={onChange}
      wizard={(close) => (
        <WallWizard
          value={value}
          heightCm={heightCm}
          hasDoors={hasDoors}
          rows={rows}
          onPick={(p) => {
            close();
            if (onPick) onPick(p);
            else if (p.system.id !== value) onChange(p.system.id);
          }}
        />
      )}
    />
  );
}

/**
 * Systemy okładzin istniejących ścian: jednostronne systemy mocowane do muru z katalogu
 * (klej, CD na ES, ATLAS M-System 3G, systemy własne).
 */
export function LiningSystemSelect({ id, value, onChange, label = 'System okładziny', heightCm, onPick, buttonLabel }: WallSelectProps) {
  const rows = wallRows(allWallSystems().filter(isLiningSystem));
  return (
    <SystemButton
      buttonLabel={buttonLabel}
      id={id}
      label={label}
      rows={rows}
      value={wallSystemById(value).id}
      onChange={onChange}
      wizard={(close) => (
        <WallWizard
          value={value}
          heightCm={heightCm}
          liningOnly
          rows={rows}
          onPick={(p) => {
            close();
            if (onPick) onPick(p);
            else if (p.system.id !== value) onChange(p.system.id);
          }}
        />
      )}
    />
  );
}

// ---------------------------------------------------------------------------
// Sufity
// ---------------------------------------------------------------------------

interface CeilingSelectProps extends Props {
  /** Krótszy bok pomieszczenia, cm – dla sufitów bez wieszaków */
  spanCm?: number;
  onPick?: (pick: CeilingPick) => void;
}

const MOUNT_OPTIONS: BigOption<CeilingMount>[] = [
  { value: 'suspended', label: 'Obniżony na wieszakach', hint: 'sufit podwieszany, miejsce na lampy i kable', pic: 'suspended' },
  { value: 'direct', label: 'Tuż pod stropem', hint: 'na uchwytach ES, profilach kapeluszowych lub łącznikach', pic: 'direct' },
  { value: 'span', label: 'Od ściany do ściany', hint: 'bez wieszaków, np. pod słabym stropem', pic: 'span' },
  { value: 'attic', label: 'Poddasze', hint: 'skosy i jętki, uchwyty do krokwi', pic: 'attic' },
];
const ROOM_OPTIONS: ChipOption<Room>[] = [
  { value: 'dry', label: 'Zwykłe pomieszczenie' },
  { value: 'humid', label: 'Łazienka, kuchnia', hint: 'płyta impregnowana' },
  { value: 'wet', label: 'Prysznic, strefa mokra', hint: 'płyta do stref mokrych' },
];
const FIRE_OPTIONS: ChipOption<FireNeed>[] = [
  { value: 0, label: 'Nie trzeba' },
  { value: 30, label: '30 min', hint: 'EI 30' },
  { value: 60, label: '60 min', hint: 'EI 60' },
  { value: 90, label: '90 min', hint: 'EI 90' },
  { value: 120, label: '120 min', hint: 'EI 120' },
];

function mountOf(s: CeilingSystem): CeilingMount {
  if (isAtticSystem(s)) return 'attic';
  if (s.kind === 'ua-span' || s.kind === 'cw-span') return 'span';
  return s.kind === 'direct' || s.kind === 'point-fix' ? 'direct' : 'suspended';
}

function CeilingWizard({ value, spanCm, rows, onPick }: { value: string; spanCm?: number; rows: Row[]; onPick: (pick: CeilingPick) => void }) {
  const [mount, setMount] = useState<CeilingMount>(mountOf(ceilingSystemById(value)));
  const [room, setRoom] = useState<Room>('dry');
  const [fire, setFire] = useState<FireNeed>(0);
  const [span, setSpan] = useState(spanCm ?? 300);
  const [maker, setMaker] = useWizardMaker(rows);
  const makers = useMemo(() => makerOptions(rows), [rows]);
  const picks = recommendCeilings({ mount, room, fire, spanCm: mount === 'span' ? span : undefined, maker: maker === 'all' ? undefined : maker });
  return (
    <>
      <div className="sys2-wizard">
        <Ask label="Jaki sufit?">
          <BigChoice label="Jaki sufit?" value={mount} options={MOUNT_OPTIONS} onChange={setMount} />
        </Ask>
        {mount === 'span' && (
          <Ask label="Rozpiętość">
            <div className="sys2-dim">
              <DimInput label="Krótszy bok pomieszczenia" unit="m" value={span} min={50} max={1000} onChange={setSpan} />
            </div>
          </Ask>
        )}
        <Ask label="Pomieszczenie">
          <Chips label="Pomieszczenie" value={room} options={ROOM_OPTIONS} onChange={setRoom} />
        </Ask>
        <Ask label="Odporność na ogień">
          <Chips label="Odporność na ogień" value={fire} options={FIRE_OPTIONS} onChange={setFire} />
        </Ask>
        {makers.length > 2 && (
          <More summary={maker !== 'all' ? MAKER_LABEL[maker] : 'producent'}>
            <Ask label="Producent">
              <Chips label="Producent" value={maker} options={makers} onChange={setMaker} />
            </Ask>
          </More>
        )}
      </div>
      <Results
        key={`${mount}|${room}|${fire}|${span}|${maker}`}
        value={value}
        empty="Żaden sufit z kart producentów nie spełnia tych wymagań. Zmniejsz wymagania albo wybierz z listy „Wszystkie”."
        rows={picks.map((p) => ({
          key: p.system.id,
          id: p.system.id,
          name: p.system.name,
          boardId: p.boardId,
          facts: ceilingPickFacts(p, ceilingMaxSpan(p.system)),
          sub: [MAKER_LABEL[makerOf(p.system)], p.variant?.code ?? p.system.code].filter(Boolean).join(' '),
          approx: p.approx,
          onPick: () => onPick(p),
        }))}
      />
    </>
  );
}

export function CeilingSystemSelect({ id, value, onChange, label = 'System sufitu', spanCm, onPick, buttonLabel }: CeilingSelectProps) {
  // ruszty tylko do poddaszy (łaty, profile kapeluszowe…) wybiera się w formularzu poddasza
  const all = allCeilingSystems().filter((s) => !s.atticFrame);
  const kinds = Object.keys(CEILING_KIND_LABEL) as CeilingKind[];
  const rows = [
    ...kinds.flatMap((k) => all.filter((s) => s.kind === k && !s.custom).map((s) => rowOf(s, CEILING_KIND_LABEL[k]))),
    ...all.filter((s) => s.custom).map((s) => rowOf(s, 'Systemy własne')),
  ];
  return (
    <SystemButton
      buttonLabel={buttonLabel}
      id={id}
      label={label}
      rows={rows}
      value={ceilingSystemById(value).id}
      onChange={onChange}
      wizard={(close) => (
        <CeilingWizard
          value={value}
          spanCm={spanCm}
          rows={rows}
          onPick={(p) => {
            close();
            if (onPick) onPick(p);
            else if (p.system.id !== value) onChange(p.system.id);
          }}
        />
      )}
    />
  );
}

// ---------------------------------------------------------------------------
// Poddasza
// ---------------------------------------------------------------------------

const ATTIC_KINDS = Object.keys(ATTIC_FRAME_KIND_LABEL) as AtticFrameKind[];
const ATTIC_FRAME_CHIPS: ChipOption<AtticFrameKind | 'any'>[] = [
  { value: 'any', label: 'Obojętnie' },
  { value: 'hanger', label: 'Profile na wieszakach', hint: 'CD 60 (lub C) na uchwytach – miejsce na wełnę pod krokwiami' },
  { value: 'hat', label: 'Profile kapeluszowe', hint: 'przykręcone wprost do krokwi' },
  { value: 'battens', label: 'Łaty drewniane', hint: 'przykręcone wprost do krokwi' },
  { value: 'between', label: 'Krokwie widoczne', hint: 'ruszt między krokwiami, spód krokwi zostaje widoczny' },
  { value: 'cross', label: 'Ruszt krzyżowy', hint: 'profile pod krokwiami i drugie w poprzek (Siniat)' },
];
const ATTIC_LAYER_OPTIONS: ChipOption<0 | 1 | 2 | 3>[] = [
  { value: 0, label: 'Obojętnie' },
  { value: 1, label: '1 płyta' },
  { value: 2, label: '2 płyty' },
  { value: 3, label: '3 płyty' },
];
const ATTIC_FIRE_OPTIONS = FIRE_OPTIONS.filter((o) => o.value <= 60);

function AtticWizard({ value, rows, onPick }: { value: string; rows: Row[]; onPick: (pick: CeilingPick) => void }) {
  const [frame, setFrame] = useState<AtticFrameKind | 'any'>('any');
  const [layers, setLayers] = useState<0 | 1 | 2 | 3>(0);
  const [room, setRoom] = useState<Room>('dry');
  const [fire, setFire] = useState<FireNeed>(0);
  const [maker, setMaker] = useWizardMaker(rows);
  const makers = useMemo(() => makerOptions(rows), [rows]);
  const picks = recommendAttics({ frame: frame === 'any' ? undefined : frame, layers: layers || undefined, room, fire, maker: maker === 'all' ? undefined : maker });
  const summary = [layers ? `${layers} ${layers === 1 ? 'płyta' : 'płyty'}` : '', maker !== 'all' ? MAKER_LABEL[maker] : ''].filter(Boolean).join(' · ');
  return (
    <>
      <div className="sys2-wizard">
        <Ask label="Na czym płyty?">
          <Chips label="Rodzaj rusztu" value={frame} options={ATTIC_FRAME_CHIPS} onChange={setFrame} />
        </Ask>
        <Ask label="Pomieszczenie">
          <Chips label="Pomieszczenie" value={room} options={ROOM_OPTIONS} onChange={setRoom} />
        </Ask>
        <Ask label="Odporność na ogień">
          <Chips label="Odporność na ogień" value={fire} options={ATTIC_FIRE_OPTIONS} onChange={setFire} />
        </Ask>
        <More summary={summary || 'ile płyt, producent'}>
          <Ask label="Ile warstw płyt">
            <Chips label="Ile warstw płyt" value={layers} options={ATTIC_LAYER_OPTIONS} onChange={setLayers} />
          </Ask>
          {makers.length > 2 && (
            <Ask label="Producent">
              <Chips label="Producent" value={maker} options={makers} onChange={setMaker} />
            </Ask>
          )}
        </More>
      </div>
      <Results
        key={`${frame}|${layers}|${room}|${fire}|${maker}`}
        value={value}
        empty="Żaden system poddasza z kart producentów nie spełnia tych wymagań. Zmniejsz wymagania albo wybierz z listy „Wszystkie”."
        rows={picks.map((p) => ({
          key: p.system.id,
          id: p.system.id,
          name: atticSystemShort(p.system, p.boardId),
          boardId: p.boardId,
          facts: ceilingPickFacts(p),
          sub: [ATTIC_FRAME_KIND_LABEL[atticFrameKind(p.system)], `${MAKER_LABEL[makerOf(p.system)]} ${p.variant?.code ?? p.system.code ?? ''}`.trim()].join(' · '),
          approx: p.approx,
          onPick: () => onPick(p),
        }))}
      />
      <p className="sys2-note">Odporność na ogień (EI) pochodzi z kart producentów. Kolejność: mniej warstw płyt, prostszy ruszt.</p>
    </>
  );
}

function atticRows(): Row[] {
  const all = allCeilingSystems().filter(isAtticSystem);
  return [
    ...ATTIC_KINDS.flatMap((k) =>
      all
        .filter((s) => !s.custom && atticFrameKind(s) === k)
        .map((s) => ({ ...rowOf(s, ATTIC_FRAME_KIND_LABEL[k]), name: s.name.replace(/^Poddasze: /, ''), short: atticSystemShort(s) })),
    ),
    ...all.filter((s) => s.custom).map((s) => ({ ...rowOf(s, 'Systemy własne'), short: s.name })),
  ];
}

/** Wybór systemu zabudowy poddasza: dobór po wymaganiach (ruszt, płyty, EI, producent) albo lista wg rodzaju rusztu */
export function AtticSystemSelect({ id, value, onChange, label = 'System zabudowy poddasza', onPick }: Props & { onPick?: (pick: CeilingPick) => void }) {
  const rows = useMemo(atticRows, []);
  return (
    <SystemButton
      id={id}
      label={label}
      rows={rows}
      value={value}
      onChange={onChange}
      wizard={(close) => (
        <AtticWizard
          value={value}
          rows={rows}
          onPick={(p) => {
            close();
            if (onPick) onPick(p);
            else if (p.system.id !== value) onChange(p.system.id);
          }}
        />
      )}
    />
  );
}

/** Ostrzeżenia z wyliczeń (np. przekroczona wysokość lub rozpiętość) */
export function Warnings({ items }: { items?: string[] }) {
  if (!items?.length) return null;
  return (
    <ul className="warnings" role="status">
      {items.map((w) => (
        <li key={w}>{w}</li>
      ))}
    </ul>
  );
}

