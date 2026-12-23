// „Nowe wyliczenie” w 3 krokach: co liczysz → wymiary → jaka ściana / jaki sufit.
// Prostymi słowami, duże pola i przyciski pod kciukiem; konkretny system dobiera quickChoice.ts z kart producentów.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { MAKER_LABEL, boardById, wallSystemById, ceilingSystemById, type StudSpacing } from '../catalog/rigips';
import { wallSystemShort } from '../catalog/systemLabel';
import { makerOf } from '../calc/recommend';
import {
  BOARD_KINDS,
  CEILING_KINDS,
  MAKER_PREFS,
  WALL_KINDS,
  quickCeilingPick,
  quickWallPick,
  thicknessCm,
  type BoardKind,
  type CeilingKind,
  type MakerPref,
  type WallKind,
} from '../calc/quickChoice';
import { createAttic, placedOpenings, quickAtticProject, quickProject, type QuickInput } from '../model/factory';
import type { Attic, Project } from '../model/types';
import { AtticEditor } from './AtticEditor';
import { DimInput } from './DimInput';
import { LaserButton } from './LaserButton';
import { CeilingSystemSelect, LiningSystemSelect, WallSystemSelect } from './SystemSelect';
import { useBack } from './back';
import { Icon } from './Icon';
import { loadLastHeight, saveLastHeight, useMakerPref } from './prefs';
import './newCalc.css';

export type What = 'wall' | 'room' | 'lining' | 'ceiling' | 'attic';

interface Props {
  onCreate: (p: Project) => void;
  onCancel: () => void;
  /** Pusty projekt – rysowanie planu */
  onBlank: () => void;
  /** Wiersz „Wczytaj pomiar z PomierzTu” (wybór pliku żyje na ekranie startowym) */
  fileRow: ReactNode;
}

const WHAT: { id: What; title: string; sub: string; topbar: string }[] = [
  { id: 'wall', title: 'Ściana', sub: 'jedna ścianka działowa albo okładzina', topbar: 'Ściana' },
  { id: 'room', title: 'Pokój z nowych ścianek', sub: 'cztery ścianki z płyt, może być z sufitem', topbar: 'Pokój' },
  { id: 'lining', title: 'Obłożyć ściany pokoju', sub: 'płyty na mury, które już stoją', topbar: 'Okładziny' },
  { id: 'ceiling', title: 'Sufit', sub: 'podwieszany albo przy stropie', topbar: 'Sufit' },
  { id: 'attic', title: 'Poddasze', sub: 'skosy, ścianki kolankowe, sufit', topbar: 'Poddasze' },
];

/** Rodzaje ścian do wyboru w kroku 3 */
const KINDS_FOR: Record<'wall' | 'room' | 'lining', WallKind[]> = {
  wall: ['partition', 'thin', 'lining'],
  room: ['partition', 'thin'],
  lining: ['lining', 'cd', 'glued'],
};

const DIM_HINT: Record<What, string> = {
  wall: 'Długość ściany i wysokość od podłogi do sufitu.',
  room: 'Wymiary wewnątrz pokoju, od ściany do ściany. Grubość ścianek doliczymy sami.',
  lining: 'Wymiary pokoju od muru do muru.',
  ceiling: 'Wymiary pokoju od ściany do ściany. Wysokość: od podłogi do stropu (betonu).',
  attic: '',
};

const DOOR_WIDTHS = [70, 80, 90, 100];

/** Wybrany system ściany: z prostego wyboru albo z „Wszystkie systemy i dobór” */
interface WallChoice {
  systemId: string;
  boardId: string;
  studSpacing: StudSpacing;
  doubleStuds: boolean;
  fire?: number;
  thickness?: number;
}
interface CeilChoice {
  systemId: string;
  boardId: string;
}

const m2 = (v: number) => v.toFixed(1).replace('.', ',');
const mFmt = (cm: number) => (cm / 100).toFixed(2).replace('.', ',');

export function NewCalc({ onCreate, onCancel, onBlank, fileRow }: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [what, setWhat] = useState<What>('wall');
  const [length, setLength] = useState(400);
  const [width, setWidth] = useState(300);
  const [height, setHeight] = useState(260);
  const [attic, setAttic] = useState<Attic>(() => createAttic());
  const [maker, saveMaker] = useMakerPref();
  const [askMaker, setAskMaker] = useState(false);
  const [board, setBoard] = useState<BoardKind>('plain');
  const [kind, setKind] = useState<WallKind>('partition');
  const [customWall, setCustomWall] = useState<WallChoice | null>(null);
  const [wool, setWool] = useState<boolean | null>(null);
  const [doors, setDoors] = useState(1);
  const [windows, setWindows] = useState(0);
  const [doorWidth, setDoorWidth] = useState(90);
  const [withCeiling, setWithCeiling] = useState(false);
  const [ceilKind, setCeilKind] = useState<CeilingKind>('suspended');
  const [customCeil, setCustomCeil] = useState<CeilChoice | null>(null);
  const [ceilWool, setCeilWool] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    loadLastHeight().then((h) => h && setHeight(h));
  }, []);
  // nowy krok zaczyna się od góry ekranu
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [step]);

  useBack(step > 1, () => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2) : s)));

  const info = WHAT.find((w) => w.id === what)!;
  const steps = what === 'attic' ? 2 : 3;
  const isWalls = what === 'wall' || what === 'room' || what === 'lining';
  const hasCeiling = what === 'ceiling' || ((what === 'room' || what === 'lining') && withCeiling);
  const pref: MakerPref = maker ?? 'any';

  const choose = (w: What) => {
    setWhat(w);
    setCustomWall(null);
    setCustomCeil(null);
    setWool(null);
    if (w === 'wall' || w === 'room' || w === 'lining') setKind(KINDS_FOR[w][0]);
    if (w === 'room') setDoors(1);
    if (w === 'lining') setDoors(0);
    setStep(2);
  };

  // ---- dobór systemów (krok 3)
  const simple = useMemo(() => {
    if (!isWalls) return {};
    const out: Partial<Record<WallKind, ReturnType<typeof quickWallPick>>> = {};
    for (const k of KINDS_FOR[what]) out[k] = quickWallPick(k, board, pref, height);
    return out;
  }, [isWalls, what, board, pref, height]);
  const simplePick = isWalls ? simple[kind] : undefined;
  const wallChoice: WallChoice | undefined =
    customWall ??
    (simplePick && {
      systemId: simplePick.system.id,
      boardId: simplePick.boardId,
      studSpacing: simplePick.studSpacing,
      doubleStuds: simplePick.doubleStuds,
      fire: simplePick.fire,
      thickness: simplePick.thickness,
    });
  const wallSys = wallChoice && wallSystemById(wallChoice.systemId);
  const woolOn = wool ?? wallSys?.insulationDefault ?? false;
  const canWool = !!wallSys && wallSys.frame !== 'glued' && wallSys.frame !== 'panel';

  const ceilPicks = useMemo(() => {
    const out: Partial<Record<CeilingKind, ReturnType<typeof quickCeilingPick>>> = {};
    for (const c of CEILING_KINDS) out[c.id] = quickCeilingPick(c.id, board, pref);
    return out;
  }, [board, pref]);
  const ceilPick = ceilPicks[ceilKind];
  const ceilChoice: CeilChoice | undefined = customCeil ?? (ceilPick && { systemId: ceilPick.system.id, boardId: ceilPick.boardId });

  const input: QuickInput | null = useMemo(() => {
    if (what === 'attic') return null;
    if (isWalls && !wallChoice) return null;
    if (hasCeiling && !ceilChoice) return null;
    return {
      mode: what,
      length,
      width,
      height,
      wallSystemId: wallChoice?.systemId ?? 'W-CW75-1',
      ceilingSystemId: ceilChoice?.systemId ?? 'S-CD-2P-1',
      withCeiling: hasCeiling,
      doors: isWalls ? doors : 0,
      windows: isWalls ? windows : 0,
      doorWidth,
      ...(wallChoice ? { wallDefaults: { boardId: wallChoice.boardId, studSpacing: wallChoice.studSpacing, insulation: canWool && woolOn } } : {}),
      ...(ceilChoice ? { ceilingBoardId: ceilChoice.boardId, ceilingInsulation: ceilWool } : {}),
      ...(what === 'room' && wallChoice?.thickness ? { wallThickness: Math.round(wallChoice.thickness) / 10 } : {}),
    };
  }, [what, isWalls, wallChoice, hasCeiling, ceilChoice, length, width, height, doors, windows, doorWidth, canWool, woolOn, ceilWool]);

  const placed = useMemo(() => (input && isWalls ? placedOpenings(quickProject(input)) : null), [input, isWalls]);

  /** Pole z błędem trzyma starą wartość – nie idziemy dalej, dopóki go nie poprawi */
  const blocked = () => {
    const bad = body.current?.querySelector<HTMLElement>('[aria-invalid="true"], .field.invalid input, .field.invalid button');
    if (!bad) return false;
    bad.focus();
    bad.scrollIntoView({ block: 'center' });
    return true;
  };

  const finish = () => {
    if (blocked()) return;
    if (what === 'attic') {
      onCreate(quickAtticProject(attic));
      return;
    }
    if (!input) return;
    const p = quickProject(input);
    if (wallChoice?.doubleStuds) for (const w of p.walls) if (w.kind !== 'existing' && w.systemId === wallChoice.systemId) w.doubleStuds = true;
    saveLastHeight(height);
    onCreate(p);
  };

  const next = () => {
    if (blocked()) return;
    if (step === 2) saveLastHeight(height);
    setStep(3);
  };

  const title = step === 3 && what !== 'attic' ? `${info.topbar} ${mFmt(length)} × ${mFmt(what === 'wall' ? height : width)} m` : step === 1 ? 'Nowe wyliczenie' : info.topbar;

  return (
    <div className="nc" ref={body}>
      <header className="nc-top">
        <button type="button" className="icon-btn" aria-label="Wstecz" onClick={() => (step === 1 ? onCancel() : setStep((step - 1) as 1 | 2))}>
          <Icon name="back" size={26} width={2.4} />
        </button>
        <h1>{title}</h1>
        {step === 2 && what !== 'attic' && <LaserButton />}
      </header>
      <div className="nc-steps" role="img" aria-label={`Krok ${step} z ${steps}`}>
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={i < step ? 'on' : ''} />
        ))}
      </div>

      {step === 1 && (
        <main className="nc-main">
          <h2 className="nc-big">Co liczysz?</h2>
          <div className="nc-tiles">
            {WHAT.map((w) => (
              <button type="button" key={w.id} className={`nc-tile nc-tile-${w.id}`} onClick={() => choose(w.id)}>
                <WhatPict what={w.id} />
                <strong>{w.title}</strong>
                <span>{w.sub}</span>
              </button>
            ))}
          </div>
          <h3 className="nc-sub">Większa robota</h3>
          <button type="button" className="nc-row" onClick={onBlank}>
            <Icon name="pencil" />
            <span>Narysuj plan całego mieszkania</span>
            <Icon name="chevR" size={20} />
          </button>
          {fileRow}
        </main>
      )}

      {step === 2 && what !== 'attic' && (
        <main className="nc-main">
          <Preview what={what} length={length} width={width} height={height} />
          <div className={`nc-dims ${what === 'wall' ? 'two' : 'three'}`} data-dim-group>
            <DimInput label="Długość" unit="m" value={length} onChange={setLength} min={20} max={10000} />
            {what !== 'wall' && <DimInput label="Szerokość" unit="m" value={width} onChange={setWidth} min={20} max={10000} />}
            <DimInput label={what === 'wall' ? 'Wysokość' : 'Wysokość do stropu'} unit="m" value={height} onChange={setHeight} min={50} max={1000} />
          </div>
          <p className="nc-hint">{DIM_HINT[what]}</p>
        </main>
      )}

      {step === 2 && what === 'attic' && (
        <main className="nc-main">
          <p className="nc-hint">Wpisz wymiary poddasza. Wymiar, który wpisujesz, świeci się na rysunku na żółto.</p>
          <AtticEditor
            attic={attic}
            edit={(fn) =>
              setAttic((a) => {
                const n = structuredClone(a);
                fn(n);
                return n;
              })
            }
          />
        </main>
      )}

      {step === 3 && (maker === undefined || askMaker) && (
        <main className="nc-main">
          <h2 className="nc-big">Na czyich materiałach pracujesz?</h2>
          <p className="nc-hint">Nazwa producenta jest na płytach i na profilach. Zapamiętam wybór – zmienisz go w ustawieniach.</p>
          <div className="nc-makers" role="radiogroup" aria-label="Producent materiałów">
            {MAKER_PREFS.map((m) => (
              <button
                type="button"
                key={m.id}
                role="radio"
                aria-checked={maker === m.id}
                className={`nc-choice ${maker === m.id ? 'on' : ''}`}
                onClick={() => {
                  saveMaker(m.id);
                  setAskMaker(false);
                  setCustomWall(null);
                  setCustomCeil(null);
                }}
              >
                <strong>{m.label}</strong>
                {m.id === 'any' && <small>pokażę systemy Rigips, najczęstsze w sklepach</small>}
              </button>
            ))}
          </div>
        </main>
      )}

      {step === 3 && maker !== undefined && maker !== null && !askMaker && (
        <main className="nc-main">
          {isWalls && (
            <>
              <h2 className="nc-big">{what === 'lining' ? 'Jak obłożyć mury?' : 'Jaka to ściana?'}</h2>
              <div role="radiogroup" aria-label="Rodzaj ściany" className="nc-options">
                {KINDS_FOR[what].map((k, i) => {
                  const pick = simple[k];
                  const meta = WALL_KINDS.find((w) => w.id === k)!;
                  const on = !customWall && kind === k;
                  return (
                    <Option
                      key={k}
                      on={on}
                      disabled={!pick}
                      tag={i === 0 ? 'Polecana' : undefined}
                      pict={<SectionPict kind={k} />}
                      title={meta.label}
                      sub={pick ? `${cap(meta.use)} · ${k === 'partition' || k === 'thin' ? 'gotowa ściana' : 'od muru'} ok. ${fmtCm(thicknessCm(pick))} cm` : `${MAKER_LABEL[makerOfPrefLabel(pref)]} nie ma takiej w katalogu dla tej płyty`}
                      detail={pick ? wallDetail(pick.system.id, pick.boardId, pick.fire) : undefined}
                      onClick={() => {
                        setKind(k);
                        setCustomWall(null);
                        setWool(null);
                      }}
                    />
                  );
                })}
                {customWall && (
                  <Option on pict={<SectionPict kind={wallSystemById(customWall.systemId).sides === 1 ? 'lining' : 'partition'} />} title="Wybrany system" sub={wallSystemById(customWall.systemId).name} detail={wallDetail(customWall.systemId, customWall.boardId, customWall.fire)} onClick={() => undefined} />
                )}
              </div>
              {(() => {
                const Select = what === 'lining' ? LiningSystemSelect : WallSystemSelect;
                return (
                  <Select
                    id="nc-all-walls"
                    label={what === 'lining' ? 'System okładziny' : 'System ściany'}
                    value={wallChoice?.systemId ?? 'W-CW75-1'}
                    heightCm={height}
                    hasDoors={what !== 'lining' && doors > 0}
                    buttonLabel={<AllRow />}
                    onChange={(id) => {
                      const s = wallSystemById(id);
                      setCustomWall({ systemId: s.id, boardId: s.defaultBoard, studSpacing: s.studSpacing, doubleStuds: false });
                      setWool(null);
                    }}
                    onPick={(p) => {
                      setCustomWall({ systemId: p.system.id, boardId: p.boardId, studSpacing: p.studSpacing, doubleStuds: p.doubleStuds, fire: p.fire, thickness: p.thickness });
                      setWool(null);
                    }}
                  />
                );
              })()}
            </>
          )}

          {what === 'ceiling' && (
            <>
              <h2 className="nc-big">Jaki sufit?</h2>
              <CeilingOptions picks={ceilPicks} kind={ceilKind} custom={customCeil} pref={pref} onKind={(k) => (setCeilKind(k), setCustomCeil(null))} />
              <CeilingSystemSelect
                id="nc-all-ceil"
                value={ceilChoice?.systemId ?? 'S-CD-2P-1'}
                spanCm={Math.min(length, width)}
                buttonLabel={<AllRow />}
                onChange={(id) => setCustomCeil({ systemId: id, boardId: ceilingSystemById(id).defaultBoard })}
                onPick={(p) => setCustomCeil({ systemId: p.system.id, boardId: p.boardId })}
              />
            </>
          )}

          {!(customWall && !hasCeiling) && (
            <>
              <h3 className="nc-sub">Płyta</h3>
              <div className="nc-boards" role="radiogroup" aria-label="Rodzaj płyty">
                {BOARD_KINDS.map((b) => (
                  <button
                    type="button"
                    key={b.id}
                    role="radio"
                    aria-checked={board === b.id}
                    className={`nc-board ${board === b.id ? 'on' : ''}`}
                    onClick={() => {
                      setBoard(b.id);
                      setCustomWall(null);
                      setCustomCeil(null);
                    }}
                  >
                    <span className="code">
                      <i style={{ background: b.color }} aria-hidden />
                      {b.code}
                    </span>
                    <strong>{b.label}</strong>
                    {b.id === 'humid' && <small>łazienka, kuchnia</small>}
                    {b.id === 'fire' && <small>kotłownia, garaż</small>}
                    {b.id === 'plain' && <small>pokoje</small>}
                  </button>
                ))}
              </div>
            </>
          )}

          {isWalls && canWool && (
            <Switch on={woolOn} onChange={setWool} label="Wełna w środku" hint={what === 'lining' || wallSys?.sides === 1 ? 'ociepla i wycisza mur' : 'wycisza – słychać mniej z drugiej strony'} />
          )}

          {isWalls && (
            <>
              <Stepper label={what === 'lining' ? 'Drzwi w murach' : 'Drzwi'} value={doors} onChange={setDoors} />
              {doors > 0 && (
                <div className="nc-seg" role="radiogroup" aria-label="Szerokość drzwi">
                  <span>Szerokość drzwi</span>
                  <div>
                    {DOOR_WIDTHS.map((d) => (
                      <button type="button" key={d} role="radio" aria-checked={doorWidth === d} className={doorWidth === d ? 'on' : ''} onClick={() => setDoorWidth(d)}>
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <Stepper label={what === 'lining' ? 'Okna w murach' : 'Okna'} value={windows} onChange={setWindows} />
              {placed && (placed.doors < doors || placed.windows < windows) && (
                <p className="nc-warn" role="status">
                  Na {what === 'wall' ? 'ścianie' : 'ścianach'} zmieści się {placed.doors < doors ? `${placed.doors} z ${doors} drzwi` : ''}
                  {placed.doors < doors && placed.windows < windows ? ' i ' : ''}
                  {placed.windows < windows ? `${placed.windows} z ${windows} okien` : ''}. Resztę pominę.
                </p>
              )}
            </>
          )}

          {(what === 'room' || what === 'lining') && (
            <>
              <Switch on={withCeiling} onChange={setWithCeiling} label="Dolicz sufit" hint="sufit z płyt w tym pokoju" />
              {withCeiling && <CeilingOptions picks={ceilPicks} kind={ceilKind} custom={customCeil} pref={pref} compact onKind={(k) => (setCeilKind(k), setCustomCeil(null))} />}
            </>
          )}

          {hasCeiling && <Switch on={ceilWool} onChange={setCeilWool} label="Wełna nad sufitem" hint="ciepło i cisza, np. pod nieogrzewanym strychem" />}

          <button type="button" className="nc-maker-row" onClick={() => setAskMaker(true)}>
            Materiały: <strong>{MAKER_PREFS.find((m) => m.id === pref)!.label}</strong> <span className="link">zmień</span>
          </button>
        </main>
      )}

      {step > 1 && !(step === 3 && (maker === undefined || maker === null || askMaker)) && (
        <footer className="nc-bottom">
          {step === 3 || what === 'attic' ? (
            <button type="button" className="btn primary nc-go" onClick={finish} disabled={what !== 'attic' && !input}>
              Policz materiały
            </button>
          ) : (
            <button type="button" className="btn primary nc-go" onClick={next}>
              Dalej
            </button>
          )}
        </footer>
      )}
    </div>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtCm = (cm: number) => String(cm).replace('.', ',');
const makerOfPrefLabel = (m: MakerPref) => (m === 'any' ? 'rigips' : m);

function wallDetail(systemId: string, boardId: string, fire?: number): string {
  const s = wallSystemById(systemId);
  const sides = s.sides === 2 ? 'płyta z obu stron' : 'płyta z jednej strony';
  return [`${MAKER_LABEL[makerOf(s)]}: ${wallSystemShort(s, boardId)}`, sides, boardById(boardId).short, fire && fire >= 30 ? `EI ${fire}` : ''].filter(Boolean).join(' · ');
}

function AllRow() {
  return (
    <span className="nc-all">
      <Icon name="sliders" />
      <span>Wszystkie systemy i dobór</span>
      <Icon name="chevR" size={20} />
    </span>
  );
}

function Option({ on, disabled, tag, pict, title, sub, detail, onClick }: { on: boolean; disabled?: boolean; tag?: string; pict: ReactNode; title: string; sub: string; detail?: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} disabled={disabled} className={`nc-option ${on ? 'on' : ''}`} onClick={onClick}>
      {pict}
      <span className="txt">
        <strong>{title}</strong>
        <span>{sub}</span>
        {detail && <small>{detail}</small>}
      </span>
      {tag && <span className="nc-tag">{tag}</span>}
      <span className="dot" aria-hidden />
    </button>
  );
}

function CeilingOptions({
  picks,
  kind,
  custom,
  pref,
  compact,
  onKind,
}: {
  picks: Partial<Record<CeilingKind, ReturnType<typeof quickCeilingPick>>>;
  kind: CeilingKind;
  custom: CeilChoice | null;
  pref: MakerPref;
  compact?: boolean;
  onKind: (k: CeilingKind) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Rodzaj sufitu" className={`nc-options ${compact ? 'compact' : ''}`}>
      {CEILING_KINDS.map((c, i) => {
        const p = picks[c.id];
        return (
          <Option
            key={c.id}
            on={!custom && kind === c.id}
            disabled={!p}
            tag={!compact && i === 0 ? 'Polecany' : undefined}
            pict={<CeilPict kind={c.id} />}
            title={c.label}
            sub={p ? cap(c.hint) : `${MAKER_LABEL[makerOfPrefLabel(pref)]} nie ma takiego w katalogu`}
            detail={p ? ceilDetail(p.system.id, p.boardId) : undefined}
            onClick={() => onKind(c.id)}
          />
        );
      })}
      {custom && <Option on pict={<CeilPict kind="suspended" />} title="Wybrany system" sub={ceilingSystemById(custom.systemId).name} detail={ceilDetail(custom.systemId, custom.boardId)} onClick={() => undefined} />}
    </div>
  );
}

function ceilDetail(systemId: string, boardId: string): string {
  const s = ceilingSystemById(systemId);
  return [MAKER_LABEL[makerOf(s)], s.code, boardById(boardId).short].filter(Boolean).join(' · ');
}

function Switch({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="nc-switch">
      <span>
        <strong>{label}</strong>
        <small>{hint}</small>
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden />
    </label>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="nc-stepper">
      <span>{label}</span>
      <button type="button" aria-label={`Mniej: ${label}`} onClick={() => onChange(Math.max(0, value - 1))} disabled={value <= 0}>
        −
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" aria-label={`Więcej: ${label}`} onClick={() => onChange(Math.min(8, value + 1))} disabled={value >= 8}>
        +
      </button>
    </div>
  );
}

/** Podgląd wymiarów: widok ściany z przodu albo rzut pokoju, z polem powierzchni */
function Preview({ what, length, width, height }: { what: What; length: number; width: number; height: number }) {
  const wall = what === 'wall';
  const a = length / 100;
  const b = (wall ? height : width) / 100;
  const k = Math.min(220 / (a || 1), 130 / (b || 1));
  const w = Math.max(50, a * k);
  const h = Math.max(36, b * k);
  const area = what === 'lining' ? 2 * (length + width) * height / 1e4 : a * b;
  const label = wall ? `${m2(area)} m²` : what === 'lining' ? `${m2(area)} m² ścian` : `${m2(area)} m²`;
  return (
    <figure className="nc-preview" aria-label={`Podgląd: ${mFmt(length)} × ${mFmt(wall ? height : width)} m`}>
      <span className="side">{mFmt(wall ? height : width)} m</span>
      <div>
        <div className={`shape shape-${what}`} style={{ width: w, height: h }}>
          <span>{label}</span>
        </div>
        <span className="bottom">{mFmt(length)} m</span>
      </div>
      {!wall && <figcaption>wys. {mFmt(height)} m</figcaption>}
    </figure>
  );
}

function WhatPict({ what }: { what: What }) {
  const c = { fill: 'var(--surface)', stroke: 'currentColor', strokeWidth: 2.5, strokeLinejoin: 'round' as const };
  const t = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 };
  return (
    <svg className="pict" viewBox="0 0 72 56" width="72" height="56" aria-hidden>
      {what === 'wall' && (
        <>
          <rect x="6" y="8" width="60" height="40" {...c} />
          <path d="M21 8v40M36 8v40M51 8v40" {...t} />
        </>
      )}
      {what === 'room' && (
        <>
          <path d="M12 6h48v44H40M28 50H12z" {...c} />
          <path d="M28 50V38a12 12 0 0112 12" {...t} />
        </>
      )}
      {what === 'lining' && (
        <>
          <rect x="4" y="4" width="64" height="48" fill="var(--masonry)" stroke="currentColor" strokeWidth="2" />
          <rect x="12" y="12" width="48" height="32" fill="var(--bg)" stroke="currentColor" strokeWidth="2" />
          <path d="M15 15h42v26H15z" fill="none" stroke="var(--accent)" strokeWidth="2.5" />
        </>
      )}
      {what === 'ceiling' && (
        <>
          <path d="M6 10h60" stroke="currentColor" strokeWidth="2.5" />
          <path d="M16 10v16M36 10v16M56 10v16" {...t} />
          <rect x="6" y="26" width="60" height="8" {...c} />
          <path d="M6 46h60" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
        </>
      )}
      {what === 'attic' && (
        <>
          <path d="M6 48V34L36 6l30 28v14z" {...c} />
          <path d="M14 48V34l12-11h20l12 11v14" {...t} />
        </>
      )}
    </svg>
  );
}

/** Przekrój ściany: płyty (kolor tekstu), ruszt na niebiesko, mur w kolorze cegły */
function SectionPict({ kind }: { kind: WallKind }) {
  const board = { fill: 'var(--surface)', stroke: 'currentColor', strokeWidth: 2 };
  const frame = { fill: 'none', stroke: 'var(--accent)', strokeWidth: 2.5 };
  return (
    <svg className="pict" viewBox="0 0 56 48" width="56" height="48" aria-hidden>
      {kind === 'partition' && (
        <>
          <rect x="4" y="6" width="7" height="36" {...board} />
          <rect x="45" y="6" width="7" height="36" {...board} />
          <path d="M11 14h34M11 34h34M17 14v20" {...frame} />
        </>
      )}
      {kind === 'thin' && (
        <>
          <rect x="10" y="6" width="7" height="36" {...board} />
          <rect x="39" y="6" width="7" height="36" {...board} />
          <path d="M17 14h22M17 34h22M22 14v20" {...frame} />
        </>
      )}
      {kind === 'lining' && (
        <>
          <rect x="2" y="4" width="14" height="40" fill="var(--masonry)" stroke="currentColor" strokeWidth="2" />
          <rect x="45" y="6" width="7" height="36" {...board} />
          <path d="M22 14h23M22 34h23M22 14v20" {...frame} />
        </>
      )}
      {kind === 'cd' && (
        <>
          <rect x="2" y="4" width="20" height="40" fill="var(--masonry)" stroke="currentColor" strokeWidth="2" />
          <path d="M22 12h8v24h-8M22 24h8" {...frame} />
          <rect x="30" y="6" width="7" height="36" {...board} />
        </>
      )}
      {kind === 'glued' && (
        <>
          <rect x="2" y="4" width="24" height="40" fill="var(--masonry)" stroke="currentColor" strokeWidth="2" />
          <path d="M28 10v4M28 22v4M28 34v4" stroke="var(--accent)" strokeWidth="4" strokeLinecap="round" />
          <rect x="30" y="6" width="7" height="36" {...board} />
        </>
      )}
    </svg>
  );
}

function CeilPict({ kind }: { kind: CeilingKind }) {
  return (
    <svg className="pict" viewBox="0 0 56 48" width="56" height="48" aria-hidden>
      <path d="M2 8h52" stroke="currentColor" strokeWidth="3" />
      {kind === 'suspended' ? <path d="M14 8v20M42 8v20M8 28h40" fill="none" stroke="var(--accent)" strokeWidth="2.5" /> : <path d="M14 8v6M42 8v6M8 14h40" fill="none" stroke="var(--accent)" strokeWidth="2.5" />}
      <rect x="4" y={kind === 'suspended' ? 30 : 16} width="48" height="6" fill="var(--surface)" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}
