import { useId, useState, type ReactNode } from 'react';
import { ceilingSystemById } from '../catalog/rigips';
import { ATTIC_REVEAL, atticFrameOf, atticGrid, pitchForRidge, ridgeHeightFor, type AtticGrid } from '../calc/attic';
import { ATTIC_WOOL_BETWEEN, ATTIC_WOOL_UNDER, type AtticResult } from '../calc/atticMaterials';
import type { Attic, AtticEnd, AtticWing } from '../model/types';
import { uid } from '../model/factory';
import { AtticRoofPlanDrawing } from '../drawings/AtticRoofDrawing';
import { DimInput } from './DimInput';
import { Picker, type PickOption } from './Picker';
import { BOARD_OPTIONS, LiningEditor } from './ElementsPanel';
import { createLining } from '../model/factory';
import { AtticSystemSelect, Warnings } from './SystemSelect';
import { VaporField } from './WoolField';
import { ceilingVaporSpec, vaporBarrierOn } from '../calc/vaporBarrier';
import { fmtNum } from './wallStyle';
import { AtticWindowsField } from './AtticWindows';
import { Icon } from './Icon';
import './attic.css';

const ROOF_OPTIONS: PickOption<Attic['roof']>[] = [
  { value: 'gable', label: 'dwuspadowy', hint: 'skosy z obu stron' },
  { value: 'mono', label: 'jednospadowy', hint: 'skos z jednej strony' },
];
const RIDGE_OPTIONS: PickOption<0 | 90>[] = [
  { value: 0, label: 'poziomo' },
  { value: 90, label: 'pionowo' },
];
const COLLAR_OPTIONS: PickOption<0 | 1>[] = [
  { value: 1, label: 'płaski sufit', hint: 'pod jętkami' },
  { value: 0, label: 'skosy do góry', hint: 'aż do kalenicy' },
];
const END_OPTIONS: PickOption<AtticEnd>[] = [
  { value: 'gable', label: 'ściana szczytowa' },
  { value: 'hip', label: 'skos (narożniki)', hint: 'dach kopertowy' },
];
const SIDE_OPTIONS: PickOption<AtticWing['side']>[] = [
  { value: 'left', label: 'lewa' },
  { value: 'right', label: 'prawa' },
];
const mmOptions = (list: number[]): PickOption<number>[] => list.map((v) => ({ value: v, label: v ? `${v} mm` : 'bez wełny', short: v ? `${v} mm` : 'bez wełny' }));
/** Pole liczbowe bez jednostki długości (kąt dachu) */
function AngleInput({ label, value, onChange, hint }: { label: string; value: number; onChange: (v: number) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-unit">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={5}
          max={80}
          step={0.5}
          value={Math.round(value * 10) / 10}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const v = Number(e.target.value.replace(',', '.'));
            if (Number.isFinite(v) && v >= 5 && v <= 80) onChange(v);
          }}
        />
        <span className="unit">°</span>
      </div>
      {hint && <small className="hint">{hint}</small>}
    </div>
  );
}

interface Props {
  attic: Attic;
  edit: (fn: (a: Attic) => void) => void;
  /** Wynik wyliczeń (gdy poddasze jest już w projekcie); bez niego liczony jest sam ruszt */
  result?: AtticResult;
}

/** Wymiar przekroju, który podświetla się na rysunku, gdy użytkownik go wpisuje */
export type AtticDim = 'width' | 'kneeLeft' | 'kneeRight' | 'pitch' | 'ridge' | 'collar';

/** Grupa pól z nagłówkiem; zwijana, gdy ma `summary` (zwinięta pokazuje podsumowanie) */
function Group({ n, title, summary, defaultOpen = true, children }: { n?: number; title: string; summary?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const body = useId();
  const head = (
    <>
      {n !== undefined && (
        <span className="at-num" aria-hidden>
          {n}
        </span>
      )}
      <span className="at-title">
        <strong>{title}</strong>
        {summary && !open && <small>{summary}</small>}
      </span>
    </>
  );
  if (summary === undefined)
    return (
      <section className="at-group">
        <h3 className="at-head">{head}</h3>
        <div className="at-body">{children}</div>
      </section>
    );
  return (
    <section className={`at-group fold ${open ? 'open' : ''}`}>
      <h3 className="at-head-wrap">
        <button type="button" className="at-head" aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
          {head}
          <Icon name="chevD" size={22} />
        </button>
      </h3>
      {open && (
        <div id={body} className="at-body">
          {children}
        </div>
      )}
    </section>
  );
}

/** Mały rysunek dachu na przycisku wyboru */
const RoofIcon = ({ mono }: { mono: boolean }) => (
  <svg viewBox="0 0 40 24" className="at-roof-ico" aria-hidden>
    <path d={mono ? 'M4 21V13L36 4v17' : 'M4 21v-7L20 4l16 10v7'} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
  </svg>
);

/** Formularz zabudowy poddasza z przekrojem rysowanym na żywo */
export function AtticEditor({ attic, edit, result }: Props) {
  const [active, setActive] = useState<AtticDim>();
  const sys = ceilingSystemById(attic.systemId);
  const grid = result?.grid ?? atticGrid(attic, sys);
  const ridge = ridgeHeightFor(attic);
  const mono = attic.roof === 'mono';
  const roof = grid.roof;
  const hangers =
    result?.hangers ??
    (roof
      ? roof.faces.reduce((n, g) => n + (g.carriers ? g.carriers.reduce((k, c) => k + c.fix.length, 0) : g.cd.reduce((k, l) => k + l.fix.length, 0)), 0) + roof.lineProfiles.reduce((n, l) => n + l.fix.length, 0)
      : grid.surfaces.reduce((n, g) => n + (g.fixS.length || g.cd.length) * g.hangerU.length, 0));
  const area = roof ? roof.faces.reduce((s, g) => s + g.boardAreaM2, 0) : grid.surfaces.reduce((s, g) => s + g.areaM2, 0);
  const cdCount = roof ? roof.faces.reduce((n, g) => n + g.cd.length, 0) : grid.surfaces.reduce((n, g) => n + g.cd.length, 0);
  const ends = attic.ends ?? ['gable', 'gable'];
  const wings = attic.wings ?? [];
  const setEnd = (i: 0 | 1, v: AtticEnd) =>
    edit((a) => {
      const e: [AtticEnd, AtticEnd] = [...(a.ends ?? ['gable', 'gable'])] as [AtticEnd, AtticEnd];
      e[i] = v;
      a.ends = e[0] === 'gable' && e[1] === 'gable' ? undefined : e;
    });
  const editWing = (id: string, fn: (w: AtticWing) => void) => edit((a) => fn(a.wings!.find((w) => w.id === id)!));
  const roofLines = roof ? { hips: roof.roof.lines.filter((l) => l.kind === 'hip').length, valleys: roof.roof.lines.filter((l) => l.kind === 'valley').length } : undefined;
  const pickSystem = (id: string, boardId: string) =>
    edit((a) => {
      const s = ceilingSystemById(id);
      a.systemId = s.id;
      a.boardId = boardId;
      // ruszt przykręcony do krokwi albo między krokwiami nie zostawia miejsca na wełnę pod krokwiami
      const fr = atticFrameOf(s);
      if (fr.mount === 'between' || (fr.mount === 'direct' && a.woolUnder > (fr.battens?.[fr.battens.length - 1].mm ?? fr.profileMm))) a.woolUnder = 0;
    });
  /** Pole wymiaru, które po dotknięciu podświetla swój wymiar na przekroju */
  const pic = (key: AtticDim) => <AtticSectionPreview attic={attic} grid={grid} active={key} />;
  const dim = (key: AtticDim, el: ReactNode) => (
    <div className={`at-dim ${active === key ? 'on' : ''}`} onFocusCapture={() => setActive(key)} onPointerDownCapture={() => setActive(key)}>
      {el}
    </div>
  );
  const shapeSummary =
    ends.every((e) => e === 'gable') && !wings.length
      ? 'zwykły dach, dwie ściany szczytowe'
      : [ends.filter((e) => e === 'hip').length ? `narożniki: ${roofLines?.hips ?? 0}` : '', wings.length ? `dobudówki: ${wings.length}, kosze: ${roofLines?.valleys ?? 0}` : ''].filter(Boolean).join(' · ');
  const windows = attic.windows?.length ?? 0;
  const linings = [attic.kneeLining && 'ścianki kolankowe', attic.gableLining && 'ściany szczytowe'].filter(Boolean).join(', ');
  const hangerWord = grid.frame.hanger ? 'wieszaków' : 'mocowań do krokwi';

  return (
    <div className="editor attic-editor at2">
      <div className="at-drawing">
        <AtticSectionPreview attic={attic} grid={grid} active={active} />
      </div>
      <div className="at-stats" role="status">
        <div>
          <strong>{fmtNum(area, 1)}</strong>
          <span>m² płyt</span>
        </div>
        <div>
          <strong>{grid.rafters.length}</strong>
          <span>krokwi</span>
        </div>
        <div>
          <strong>{hangers}</strong>
          <span>{hangerWord}</span>
        </div>
      </div>
      <p className="at-frame-line attic-summary">
        Ruszt: {cdCount} {roof ? 'odcinków' : 'linii'} {grid.frame.profileLabel} co {grid.cdSpacing} cm{grid.carrier ? ` na ${grid.carrier.label} pod każdą krokwią` : ''} ·{' '}
        {grid.depthMm < 0 ? `płyty ${-grid.depthMm} mm nad spodem krokwi` : `zabudowa ${grid.depthMm} mm pod krokwią`}
      </p>

      <Group n={1} title="Kształt i wymiary">
        <div className="field">
          <span className="label">Dach</span>
          <div className="seg at-roof" role="radiogroup" aria-label="Dach">
            {ROOF_OPTIONS.map((o) => (
              <button type="button" key={o.value} role="radio" aria-checked={attic.roof === o.value} className={attic.roof === o.value ? 'on' : ''} onClick={() => edit((a) => void (a.roof = o.value))}>
                <RoofIcon mono={o.value === 'mono'} />
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid-2" data-dim-group>
          {dim('width', <DimInput picture={pic('width')} label="Szerokość" unit="m" value={attic.width} min={100} max={3000} hint={mono ? 'między ścianami' : 'między ściankami kolankowymi'} onChange={(v) => edit((a) => void (a.width = v))} />)}
          <DimInput label="Długość" unit="m" value={attic.length} min={50} max={5000} hint="wzdłuż kalenicy" onChange={(v) => edit((a) => void (a.length = v))} />
          {dim(
            'kneeLeft',
            <DimInput
              picture={pic('kneeLeft')}
              label={mono ? 'Niższa ściana' : 'Ścianka kolankowa lewa'}
              unit="cm"
              value={attic.kneeLeft}
              min={0}
              max={400}
              hint="od podłogi do spodu krokwi"
              onChange={(v) => edit((a) => void (a.kneeLeft = v))}
            />,
          )}
          {!mono &&
            dim('kneeRight', <DimInput picture={pic('kneeRight')} label="Ścianka kolankowa prawa" unit="cm" value={attic.kneeRight} min={0} max={400} hint="od podłogi do spodu krokwi" onChange={(v) => edit((a) => void (a.kneeRight = v))} />)}
          {dim('pitch', <AngleInput label="Kąt dachu" value={attic.pitch} onChange={(v) => edit((a) => void (a.pitch = v))} hint="albo wpisz wysokość obok" />)}
          {dim(
            'ridge',
            <DimInput
              picture={pic('ridge')}
              label={mono ? 'Wysokość przy wyższej ścianie' : 'Wysokość pod kalenicą'}
              unit="m"
              value={Math.round(ridge)}
              min={Math.max(attic.kneeLeft, mono ? 0 : attic.kneeRight) + 10}
              max={2000}
              hint="od podłogi do spodu krokwi; kąt policzy się sam"
              onChange={(v) => edit((a) => void (a.pitch = Math.round(pitchForRidge(a, v) * 10) / 10))}
            />,
          )}
        </div>
        <div className="field">
          <span className="label">Co robimy u góry</span>
          <Picker
            label="Co robimy u góry"
            value={attic.collarHeight === undefined ? 0 : 1}
            mode="segments"
            options={COLLAR_OPTIONS}
            onChange={(v) => edit((a) => void (a.collarHeight = v ? Math.min(260, Math.round(ridgeHeightFor(a)) - 30) : undefined))}
          />
        </div>
        {attic.collarHeight !== undefined && (
          <div className="grid-2">
            {dim('collar', <DimInput picture={pic('collar')} label="Wysokość sufitu" unit="m" value={attic.collarHeight} min={100} max={1000} hint="od podłogi do spodu jętek" onChange={(v) => edit((a) => void (a.collarHeight = v))} />)}
          </div>
        )}
        {attic.plan && (
          <div className="field">
            <span className="label">Kalenica na planie</span>
            <Picker label="Kalenica na planie" value={attic.planRot ?? 0} mode="segments" options={RIDGE_OPTIONS} onChange={(v) => edit((a) => void (a.planRot = v))} />
          </div>
        )}
      </Group>

      {!mono && (
        <Group title="Narożniki dachu i kosze" summary={shapeSummary} defaultOpen={!ends.every((e) => e === 'gable') || wings.length > 0}>
          <p className="at-note">Tylko gdy dach ma narożniki (kopertowy) albo dobudówkę w kształcie L / T. Zwykły dach dwuspadowy zostaw bez zmian.</p>
          <div className="field">
            <span className="label">Przy 1. ścianie szczytowej</span>
            <Picker label="Zakończenie przy 1. ścianie szczytowej" value={ends[0]} mode="segments" options={END_OPTIONS} onChange={(v) => setEnd(0, v)} />
          </div>
          <div className="field">
            <span className="label">Przy 2. ścianie szczytowej</span>
            <Picker label="Zakończenie przy 2. ścianie szczytowej" value={ends[1]} mode="segments" options={END_OPTIONS} onChange={(v) => setEnd(1, v)} />
          </div>
          {wings.map((w, i) => (
            <fieldset key={w.id} className="attic-wing">
              <legend>
                Dobudówka {i + 1} (kosze){' '}
                <button type="button" className="btn small" onClick={() => edit((a) => void (a.wings = a.wings!.filter((x) => x.id !== w.id)))}>
                  Usuń
                </button>
              </legend>
              <div className="field">
                <span className="label">Strona</span>
                <Picker label="Strona dobudówki" value={w.side} mode="segments" options={SIDE_OPTIONS} onChange={(v) => editWing(w.id, (x) => void (x.side = v))} />
              </div>
              <div className="grid-2" data-dim-group>
                <DimInput label="Oś dobudówki od 1. ściany szczytowej" unit="m" value={w.at} min={0} max={attic.length} onChange={(v) => editWing(w.id, (x) => void (x.at = v))} />
                <DimInput label="Szerokość dobudówki" unit="m" value={w.width} min={100} max={attic.length} hint="między jej ściankami kolankowymi" onChange={(v) => editWing(w.id, (x) => void (x.width = v))} />
                <DimInput label="Wysunięcie od ścianki kolankowej" unit="m" value={w.length} min={0} max={3000} onChange={(v) => editWing(w.id, (x) => void (x.length = v))} />
              </div>
              <div className="field">
                <span className="label">Koniec dobudówki</span>
                <Picker label="Koniec dobudówki" value={w.end} mode="segments" options={END_OPTIONS} onChange={(v) => editWing(w.id, (x) => void (x.end = v))} />
              </div>
            </fieldset>
          ))}
          <button
            type="button"
            className="btn at-add"
            onClick={() =>
              edit((a) => {
                const width = Math.min(a.length, Math.round(a.width * 0.6));
                a.wings = [...(a.wings ?? []), { id: uid(), side: 'left', at: Math.round(a.length / 2), width, length: 300, end: 'gable' }];
              })
            }
          >
            <Icon name="plus" size={22} /> Dobudówka z koszami (dach L / T)
          </button>
          {roof && <AtticRoofPlanDrawing attic={attic} roof={roof} title="Rzut dachu" />}
        </Group>
      )}

      <Group n={2} title="Krokwie">
        <div className="grid-2" data-dim-group>
          <DimInput label="Rozstaw krokwi" unit="cm" value={attic.rafterSpacing} min={30} max={200} hint="od środka do środka sąsiednich" onChange={(v) => edit((a) => void (a.rafterSpacing = v))} />
          <DimInput label="Wysokość krokwi" unit="cm" value={attic.rafterHeight} min={8} max={40} hint="tyle wełny zmieści się między nimi" onChange={(v) => edit((a) => void (a.rafterHeight = v))} />
          <DimInput label="Grubość krokwi" unit="cm" value={attic.rafterWidth} min={3} max={30} onChange={(v) => edit((a) => void (a.rafterWidth = v))} />
          <DimInput
            label="Pierwsza krokiew od ściany szczytowej"
            unit="cm"
            value={attic.firstRafter}
            min={0}
            max={200}
            hint="do środka krokwi"
            onChange={(v) => edit((a) => void (a.firstRafter = v))}
          />
        </div>
      </Group>

      <Group n={3} title="Płyty, ruszt i wełna">
        <div className="field attic-system">
          <label htmlFor={`as-${attic.id}`}>System</label>
          <AtticSystemSelect
            id={`as-${attic.id}`}
            value={sys.id}
            onChange={(id) => pickSystem(id, ceilingSystemById(id).defaultBoard)}
            onPick={(p) => pickSystem(p.system.id, p.boardId)}
          />
          <small className="hint">{sys.info}</small>
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor={`ab-${attic.id}`}>Płyta</label>
            <Picker id={`ab-${attic.id}`} label="Płyta" value={attic.boardId} options={BOARD_OPTIONS()} onChange={(v) => edit((a) => void (a.boardId = v))} />
          </div>
          <div className="field">
            <label htmlFor={`aw1-${attic.id}`}>Wełna między krokwiami</label>
            <Picker id={`aw1-${attic.id}`} label="Wełna między krokwiami" value={attic.woolBetween} mode="sheet" options={mmOptions(ATTIC_WOOL_BETWEEN)} onChange={(v) => edit((a) => void (a.woolBetween = v))} />
          </div>
          {grid.frame.mount === 'between' ? (
            <DimInput
              label="Widoczna część krokwi"
              unit="cm"
              value={attic.reveal ?? ATTIC_REVEAL}
              min={0}
              max={Math.max(0, attic.rafterHeight - 4)}
              hint="od lica płyt do spodu krokwi"
              onChange={(v) => edit((a) => void (a.reveal = v))}
            />
          ) : (
            <div className="field">
              <label htmlFor={`aw2-${attic.id}`}>Wełna pod krokwiami</label>
              <Picker id={`aw2-${attic.id}`} label="Wełna pod krokwiami" value={attic.woolUnder} mode="sheet" options={mmOptions(ATTIC_WOOL_UNDER)} onChange={(v) => edit((a) => void (a.woolUnder = v))} />
              <small className="hint">
                {grid.frame.mount === 'direct'
                  ? `ruszt leży na krokwiach: mieści się najwyżej ${Math.round(grid.profileMm)} mm`
                  : grid.hangerSize
                    ? `druga warstwa w poprzek krokwi, obniża zabudowę · dobrany ${grid.frame.hangerLabel ?? 'wieszak'}: ${grid.hangerSize.name}`
                    : 'druga warstwa w poprzek krokwi, obniża zabudowę'}
              </small>
            </div>
          )}
        </div>
        <VaporField spec={ceilingVaporSpec(sys)} enabled={vaporBarrierOn(attic.vaporBarrier, ceilingVaporSpec(sys))} areaM2={area} onToggle={(on) => edit((a) => void (a.vaporBarrier = on))} />
      </Group>

      <Group n={4} title="Okna dachowe" summary={windows ? `${windows} ${windows === 1 ? 'okno' : windows < 5 ? 'okna' : 'okien'}` : 'brak okien'} defaultOpen={windows > 0}>
        <AtticWindowsField attic={attic} grid={grid} edit={edit} title={false} />
      </Group>

      <Group n={5} title="Ściany pod skosami" summary={linings ? `obłożone: ${linings}` : 'nie obkładamy'} defaultOpen={!!linings}>
        <p className="at-note">Zaznacz, jeśli ścianki kolankowe lub ściany szczytowe też będą obłożone płytami.</p>
        {(
          [
            ['kneeLining', attic.roof === 'mono' ? 'Ścianka kolankowa i ściana wysoka' : 'Ścianki kolankowe', ['knee-left', 'knee-right']],
            ['gableLining', 'Ściany szczytowe (obie)', ['gable']],
          ] as const
        ).map(([key, label, ids]) => {
          const faces = result?.walls.filter((w) => (ids as readonly string[]).includes(w.face.id)) ?? [];
          return (
            <LiningEditor
              key={key}
              label={label}
              lining={attic[key]}
              result={
                attic[key] && result
                  ? { info: { netAreaM2: faces.reduce((t, w) => t + w.areaM2 * w.face.count, 0), warnings: faces.flatMap((w) => w.warnings) } }
                  : undefined
              }
              onToggle={(on) =>
                edit((a) => {
                  if (on) a[key] = createLining(1, 'O-CD-1');
                  else delete a[key];
                })
              }
              onEdit={(fn) =>
                edit((a) => {
                  const l = a[key];
                  if (l) fn(l);
                })
              }
              idBase={`${attic.id}-${key}`}
              areaLabel="okładziny, płyty docięte do skosu"
            />
          );
        })}
      </Group>

      <Warnings items={result?.warnings ?? grid.warnings} />
      <details className="attic-assumptions">
        <summary>Założenia wyliczeń ({(result?.assumptions ?? grid.assumptions).length})</summary>
        <ul>
          {(result?.assumptions ?? grid.assumptions).map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Przekrój poprzeczny: mury, krokwie, wełna, lico płyt, linie CD i wymiary */
export function AtticSectionPreview({ attic, grid, active }: { attic: Attic; grid: AtticGrid; active?: AtticDim }) {
  const W = attic.width;
  const st = grid.structure;
  const top = Math.max(st.ridgeHeight, ...st.surfaces.map((s) => Math.max(s.a.z, s.b.z))) + attic.rafterHeight + 20;
  const pad = 120;
  const wall = 25;
  const X = (x: number) => x;
  const Z = (z: number) => top - z;
  const pitch = (attic.pitch * Math.PI) / 180;
  const rh = attic.rafterHeight / Math.cos(pitch);
  const slopes = st.surfaces.filter((s) => s.kind === 'slope');
  const collar = st.surfaces.find((s) => s.kind === 'collar');
  const face = grid.section.surfaces;
  const poly = (pts: { x: number; z: number }[]) => pts.map((p) => `${X(p.x).toFixed(1)},${Z(p.z).toFixed(1)}`).join(' ');
  const outline = (list: typeof face) => list.flatMap((q, i) => (q.id === 'right' ? (i === 0 ? [q.b, q.a] : [q.a]) : i === 0 ? [q.a, q.b] : [q.b]));
  const facePts = outline(face);
  const mono = attic.roof === 'mono';
  const rightH = mono ? st.ridgeHeight : attic.kneeRight;
  const vbW = W + 2 * (wall + pad);
  // tekst czytelny także na telefonie: ok. 1/30 szerokości rysunku
  const fs = Math.max(22, vbW / 24);
  const dimY = Z(0) + fs;
  const on = (k: AtticDim) => (active === k ? 'on' : '');

  return (
    <svg
      className="attic-section"
      viewBox={`${-wall - pad} ${-fs} ${vbW} ${top + 3.4 * fs}`}
      style={{ fontSize: fs }}
      role="img"
      aria-label={`Przekrój poddasza: szerokość ${fmtNum(W / 100)} m, kalenica ${fmtNum(st.ridgeHeight / 100)} m, kąt ${fmtNum(attic.pitch, 1)}°`}
    >
      {/* posadzka i mury */}
      <line x1={-wall - 10} y1={Z(0)} x2={W + wall + 10} y2={Z(0)} className="as-floor" />
      {attic.kneeLeft > 0 && <rect x={-wall} y={Z(attic.kneeLeft)} width={wall} height={attic.kneeLeft} className="as-masonry" />}
      {rightH > 0 && <rect x={W} y={Z(rightH)} width={wall} height={rightH} className="as-masonry" />}
      {/* krokwie i wełna między nimi */}
      {slopes.map((s) => {
        const up = { x: st.ridgeX, z: st.ridgeHeight };
        const low = s.id === 'left' ? { x: 0, z: attic.kneeLeft } : { x: W, z: attic.kneeRight };
        const wool = Math.min(attic.woolBetween / 10, attic.rafterHeight) / Math.cos(pitch);
        return (
          <g key={s.id}>
            <polygon points={poly([low, up, { x: up.x, z: up.z + rh }, { x: low.x, z: low.z + rh }])} className="as-rafter" />
            {attic.woolBetween > 0 && (
              <polygon points={poly([s.a.z > low.z ? s.a : low, s.b, { x: s.b.x, z: s.b.z + wool }, { x: low.x, z: low.z + wool }])} className="as-wool" />
            )}
          </g>
        );
      })}
      {collar && (
        <g>
          <rect x={collar.a.x} y={Z(collar.a.z + 14)} width={collar.run} height={14} className="as-rafter" />
          {attic.woolBetween > 0 && <rect x={collar.a.x} y={Z(collar.a.z + Math.min(attic.woolBetween / 10, 30))} width={collar.run} height={Math.min(attic.woolBetween / 10, 30)} className="as-wool" />}
        </g>
      )}
      {/* wełna pod krokwiami: pas między spodem konstrukcji a licem płyt */}
      {attic.woolUnder > 0 && face.length > 0 && (
        <polygon
          points={poly([...facePts, ...outline(st.surfaces).reverse()])}
          className="as-wool under"
        />
      )}
      {/* lico płyt i linie CD */}
      <polyline points={poly(facePts)} className="as-board" />
      {grid.surfaces.flatMap((g) =>
        g.cd.map((sPos) => {
          const k = g.surface.run ? sPos / g.surface.run : 0;
          const x = g.surface.a.x + (g.surface.b.x - g.surface.a.x) * k;
          const z = g.surface.a.z + (g.surface.b.z - g.surface.a.z) * k;
          return <circle key={`${g.surface.id}-${sPos}`} cx={X(x)} cy={Z(z)} r={3.2} className="as-cd" />;
        }),
      )}
      {/* wymiary; ten, który użytkownik właśnie wpisuje, jest podświetlony */}
      <line x1={0} y1={dimY} x2={W} y2={dimY} className={`as-dim ${on('width')}`} />
      <text x={W / 2} y={dimY + fs} textAnchor="middle" className={`as-text ${on('width')}`}>
        {fmtNum(W / 100)} m
      </text>
      {attic.kneeLeft > 0 && (
        <>
          <line x1={-wall - 8} y1={Z(0)} x2={-wall - 8} y2={Z(attic.kneeLeft)} className={`as-dim ${on('kneeLeft')}`} />
          <text x={-wall - 16} y={Z(attic.kneeLeft / 2)} textAnchor="end" dominantBaseline="middle" className={`as-text ${on('kneeLeft')}`}>
            {Math.round(attic.kneeLeft)}
          </text>
        </>
      )}
      {!mono && attic.kneeRight > 0 && (
        <>
          <line x1={W + wall + 8} y1={Z(0)} x2={W + wall + 8} y2={Z(attic.kneeRight)} className={`as-dim ${on('kneeRight')}`} />
          <text x={W + wall + 16} y={Z(attic.kneeRight / 2)} textAnchor="start" dominantBaseline="middle" className={`as-text ${on('kneeRight')}`}>
            {Math.round(attic.kneeRight)}
          </text>
        </>
      )}
      {/* wysokość pod kalenicą: pionowa kreska od podłogi */}
      <line x1={mono ? W - 14 : st.ridgeX} y1={Z(0)} x2={mono ? W - 14 : st.ridgeX} y2={Z(st.ridgeHeight)} className={`as-dim dash ${on('ridge')}`} />
      {collar && (
        <>
          <line x1={collar.a.x + collar.run * 0.25} y1={Z(0)} x2={collar.a.x + collar.run * 0.25} y2={Z(collar.a.z)} className={`as-dim ${on('collar')}`} />
          <text x={collar.a.x + collar.run / 2} y={Z(collar.a.z) + 1.5 * fs} textAnchor="middle" className={`as-text ${on('collar')}`}>
            sufit {fmtNum((attic.collarHeight ?? 0) / 100)} m
          </text>
        </>
      )}
      <text x={mono ? W - 10 : st.ridgeX} y={Z(st.ridgeHeight) + (collar ? -attic.rafterHeight - fs * 0.4 : 2.5 * fs)} textAnchor={mono ? 'end' : 'middle'} className="as-text">
        <tspan className={on('ridge')}>{fmtNum(st.ridgeHeight / 100)} m</tspan> · <tspan className={on('pitch')}>{fmtNum(attic.pitch, 1)}°</tspan>
      </text>
    </svg>
  );
}
