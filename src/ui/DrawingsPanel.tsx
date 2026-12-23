import { AtticBoardsDrawing, AtticSectionDrawing, AtticSurfaceDrawing } from '../drawings/AtticDrawing';
import { AtticWindowSection } from '../drawings/AtticWindowDrawing';
import { windowLabel } from '../calc/atticWindows';
import { AtticRoofBoardsDrawing, AtticRoofFaceDrawing, AtticRoofPlanDrawing } from '../drawings/AtticRoofDrawing';
import { AtticWallBoardsDrawing, AtticWallFrameDrawing } from '../drawings/AtticWallDrawing';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { liningAsWall, liningLayout, wallLayout, type WallLayout } from '../calc/layout';
import { ceilingVaporSpec, vaporBarrierOn, wallVaporSpec } from '../calc/vaporBarrier';
import { ceilingFixerGrid, ceilingInsulation, liningKey, profileName, unitLabel, wallInsulation } from '../calc/materials';
import type { MaterialLine, ProjectCalc, Requirement } from '../calc/materials';
import { ceilingDropCm, studAxesFromStart, workSteps, type WorkInput } from '../calc/montage';
import { PRODUCTS, boardById, ceilingSystemById, sideLayers, wallSystemById, type WallSystem } from '../catalog/rigips';
import { CeilingBoardsDrawing, CeilingGridDrawing } from '../drawings/CeilingDrawing';
import { JunctionDetail, OpeningDetail, type DetailKind } from '../drawings/Details';
import { CeilingSection, WallSection } from '../drawings/Sections';
import { WallBoardsDrawing, WallBracketsDrawing, WallFixersDrawing, WallFrameDrawing, faceName } from '../drawings/WallDrawing';
import { CeilingFixersDrawing } from '../drawings/CeilingDrawing';
import { analyzeJunctions, type WallJunctions } from '../geometry/geometry';
import { buildContacts, type ContactModel } from '../geometry/contacts';
import { isNewWall } from '../geometry/geometry';
import type { Attic, Ceiling, Lining, Project, Wall } from '../model/types';
import { fmtNum } from './wallStyle';
import './montage.css';

interface Props {
  project: Project;
  calc: ProjectCalc;
  /** od razu wersja do druku (wszystkie elementy i rysunki) – używane w testach */
  printAll?: boolean;
}

/** Zakładki jednego elementu */
type Part = 'frame' | 'boards' | 'section';
const PART_LABEL: Record<Part, string> = { frame: 'Konstrukcja', boards: 'Układ płyt', section: 'Przekrój' };

/** Element do pokazania na ekranie Montaż: ściana, okładzina muru, sufit albo poddasze */
type Item =
  | { key: string; label: string; type: 'wall'; wall: Wall; j: WallJunctions }
  | { key: string; label: string; type: 'lining'; wall: Wall; lining: Lining }
  | { key: string; label: string; type: 'ceiling'; ceiling: Ceiling }
  | { key: string; label: string; type: 'attic'; attic: Attic };

// wybór elementu i zakładki przeżywa przejście do Planu i z powrotem (na czas otwartej aplikacji)
const remembered = new Map<string, { item?: string; part?: Part }>();

const fmtQty = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','));

/** Lista cięć profili jednego elementu: produkt → [długość cm, sztuk] */
function cutList(req: Requirement) {
  return Object.entries(req.pieces)
    .map(([pid, lens]) => {
      const m = new Map<number, number>();
      for (const l of lens) {
        const k = Math.round(l * 100);
        m.set(k, (m.get(k) ?? 0) + 1);
      }
      return {
        pid,
        name: profileName(PRODUCTS[pid]?.name ?? pid, req.maker ? new Set([req.maker]) : undefined),
        rows: [...m.entries()].sort((a, b) => b[0] - a[0]),
        total: lens.reduce((a, b) => a + b, 0),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}

function CutTable({ req, title, studs }: { req: Requirement; title: string; studs?: boolean }) {
  const list = cutList(req);
  if (!list.length) return null;
  return (
    <div className="cut-list">
      <h4>{title}</h4>
      <table>
        <thead>
          <tr>
            <th>Element</th>
            <th>Długości do cięcia</th>
            <th className="num">Razem</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.pid}>
              <td>{r.name}</td>
              <td>
                {r.rows.map(([len, n]) => (
                  <span key={len} className="cut-chip">
                    {n} × {len} cm
                  </span>
                ))}
              </td>
              <td className="num">{fmtNum(r.total)} mb</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        {studs && 'Słupki mają tu pełną wysokość pomieszczenia – tnij je ok. 1 cm krócej, wtedy łatwo wejdą między profile UW. '}
        Bez zapasu. Ile profili kupić (po rozkroju), jest na liście zakupów.
      </p>
    </div>
  );
}

const JUNCTION_DETAIL: Record<string, DetailKind | undefined> = {
  corner: 'corner',
  'tee-through': 'tee',
  'tee-abut': 'tee',
  cross: 'cross',
  'existing-wall': 'existing-wall',
  free: 'free',
};

const wallVapor = (w: Wall) => vaporBarrierOn(w.vaporBarrier, wallVaporSpec(wallSystemById(w.systemId)));
const ceilingVapor = (c: Ceiling) => vaporBarrierOn(c.vaporBarrier, ceilingVaporSpec(ceilingSystemById(c.systemId)));
const isLiningFrame = (sys: WallSystem) => sys.frame === 'glued' || sys.frame === 'cd-lining' || sys.frame === 'point-fix' || sys.frame === 'hat-lining';
const isStudFrame = (sys: WallSystem) => sys.frame === 'single' || sys.frame === 'double' || sys.frame === 'separate';

/** Zakładki dostępne dla elementu: płyty na klej nie mają konstrukcji */
function partsOf(item: Item): Part[] {
  if (item.type === 'lining' && wallSystemById(item.lining.systemId).frame === 'glued') return ['boards', 'section'];
  return ['frame', 'boards', 'section'];
}

/** Kolejność prac dla elementu */
function stepsOf(item: Item): string[] {
  const wallInput = (sys: WallSystem, w: Wall, vapor: boolean): WorkInput => ({
    kind:
      sys.frame === 'glued' || sys.frame === 'point-fix' || sys.frame === 'panel' || sys.frame === 'cd-lining' || sys.frame === 'hat-lining'
        ? sys.frame
        : 'stud',
    sides: sys.sides,
    wool: !!wallInsulation(w, sys),
    openings: w.openings.length > 0,
    vapor,
  });
  switch (item.type) {
    case 'wall':
      return workSteps(wallInput(wallSystemById(item.wall.systemId), item.wall, wallVapor(item.wall)));
    case 'lining': {
      const lw = liningAsWall(item.wall, item.lining);
      return workSteps(wallInput(wallSystemById(item.lining.systemId), lw, wallVapor(lw)));
    }
    case 'ceiling': {
      const sys = ceilingSystemById(item.ceiling.systemId);
      const kind =
        sys.kind === 'point-fix'
          ? 'ceiling-fix'
          : sys.kind === 'direct'
            ? 'ceiling-direct'
            : sys.kind === 'ua-span' || sys.kind === 'cw-span'
              ? 'ceiling-span'
              : 'ceiling-hung';
      return workSteps({ kind, wool: !!ceilingInsulation(item.ceiling), vapor: ceilingVapor(item.ceiling), twoLevel: sys.kind === 'two-level' });
    }
    case 'attic': {
      const a = item.attic;
      return workSteps({ kind: 'attic', wool: a.woolBetween > 0 || a.woolUnder > 0, vapor: vaporBarrierOn(a.vaporBarrier, ceilingVaporSpec(ceilingSystemById(a.systemId))) });
    }
  }
}

export function DrawingsPanel({ project, calc, printAll = false }: Props) {
  const junctions = useMemo(() => analyzeJunctions(project), [project]);
  // okładziny istniejących ścian (mur + płyty na kleju, CD 60 albo łącznikach ATLAS)
  const contacts = useMemo(() => buildContacts(project), [project]);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    project.walls
      .filter((w) => calc.walls.has(w.id))
      .forEach((w) => out.push({ key: `w:${w.id}`, label: `Ściana ${project.walls.indexOf(w) + 1}`, type: 'wall', wall: w, j: junctions.get(w.id)! }));
    const existing = project.walls.filter((w) => !isNewWall(w));
    for (const w of existing) {
      const ls = (w.linings ?? []).filter((l) => calc.linings.has(liningKey(w.id, l.side)));
      for (const l of ls) {
        const side = (w.linings ?? []).length > 1 ? (l.side === 1 ? ', str. 1' : ', str. 2') : '';
        out.push({ key: `l:${w.id}:${l.side}`, label: `Okładzina muru ${existing.indexOf(w) + 1}${side}`, type: 'lining', wall: w, lining: l });
      }
    }
    project.ceilings
      .filter((c) => calc.ceilings.has(c.id))
      .forEach((c) => out.push({ key: `c:${c.id}`, label: `Sufit ${project.ceilings.indexOf(c) + 1}`, type: 'ceiling', ceiling: c }));
    (project.attics ?? [])
      .filter((a) => calc.attics.has(a.id))
      .forEach((a, i) => out.push({ key: `a:${a.id}`, label: `Poddasze ${i + 1}`, type: 'attic', attic: a }));
    return out;
  }, [project, calc, junctions]);

  const mem = remembered.get(project.id) ?? {};
  const [sel, setSel] = useState<string | undefined>(mem.item);
  const [partSel, setPartSel] = useState<Part>(mem.part ?? 'frame');
  const [printing, setPrinting] = useState(printAll);
  const item = items.find((x) => x.key === sel) ?? items[0];
  const parts = item ? partsOf(item) : [];
  const part = parts.includes(partSel) ? partSel : parts[0];
  useEffect(() => {
    remembered.set(project.id, { item: item?.key, part: partSel });
  }, [project.id, item?.key, partSel]);

  // druk (także Ctrl+P): na czas drukowania rysujemy wszystkie elementy ze wszystkimi zakładkami
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  const print = () => {
    flushSync(() => setPrinting(true));
    window.print();
  };

  if (!item)
    return (
      <div className="empty">
        <h3>Brak rysunków</h3>
        <p>Dodaj ścianę, sufit lub poddasze na Planie, a rysunki montażowe przygotują się same.</p>
      </div>
    );

  const steps = stepsOf(item);

  return (
    <div className="drawings montage">
      <div className="no-print mt-screen">
        {items.length > 1 && (
          <div className="mt-picker" role="tablist" aria-label="Element do montażu">
            {items.map((x) => (
              <button key={x.key} role="tab" aria-selected={x.key === item.key} className={x.key === item.key ? 'on' : ''} onClick={() => setSel(x.key)}>
                {x.label}
              </button>
            ))}
          </div>
        )}

        <section className="card mt-card">
          <header className="mt-head">
            <div className="mt-title">
              <h3>{item.label}</h3>
              <ItemSummary item={item} project={project} calc={calc} contacts={contacts} />
            </div>
            <button className="btn mt-print" onClick={print} aria-label="Drukuj albo zapisz PDF ze wszystkimi rysunkami">
              <svg viewBox="0 0 24 24" aria-hidden>
                <path d="M6 9V3h12v6M6 18H4a1 1 0 01-1-1v-6a2 2 0 012-2h14a2 2 0 012 2v6a1 1 0 01-1 1h-2M6 14h12v7H6z" />
              </svg>
              <span>PDF</span>
            </button>
          </header>
          {item.type === 'ceiling' && <CeilingDrop c={item.ceiling} calc={calc} />}

          <details className="mt-steps">
            <summary>
              Kolejność prac <span className="muted">· {steps.length} kroków</span>
            </summary>
            <ol>
              {steps.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </details>

          {parts.length > 1 && (
            <div className="mt-tabs" role="tablist" aria-label="Rysunek">
              {parts.map((p) => (
                <button key={p} role="tab" aria-selected={p === part} className={p === part ? 'on' : ''} onClick={() => setPartSel(p)}>
                  {PART_LABEL[p]}
                </button>
              ))}
            </div>
          )}
          <p className="mt-units muted">Wymiary w centymetrach · dotknij rysunku, żeby powiększyć</p>
          <div className="mt-body" role="tabpanel">
            <ItemPart item={item} part={part} project={project} calc={calc} contacts={contacts} />
          </div>
        </section>
      </div>

      {printing && <PrintAll items={items} project={project} calc={calc} contacts={contacts} />}
    </div>
  );
}

/** Krótki opis pod nazwą elementu: wymiary, system, płyta */
function ItemSummary({ item, project, calc, contacts }: { item: Item; project: Project; calc: ProjectCalc; contacts: ContactModel }) {
  switch (item.type) {
    case 'wall': {
      const sys = wallSystemById(item.wall.systemId);
      const l = wallLayout(project, item.wall, item.j);
      return (
        <span className="muted small">
          {fmtNum(l.L)} × {fmtNum(l.H)} m · {sys.name} · płyta {boardById(item.wall.boardId).short}
        </span>
      );
    }
    case 'lining': {
      const sys = wallSystemById(item.lining.systemId);
      const l = liningLayout(project, item.wall, item.lining, contacts);
      return (
        <span className="muted small">
          {fmtNum(l.L)} × {fmtNum(l.H)} m · {sys.name} · płyta {boardById(item.lining.boardId).short}
          {item.wall.backing ? ' · mur dodany automatycznie' : ''}
        </span>
      );
    }
    case 'ceiling': {
      const r = calc.ceilings.get(item.ceiling.id)!;
      return (
        <span className="muted small">
          {fmtNum(r.areaM2, 1)} m² · obwód {fmtNum(r.perimeterM)} m · {ceilingSystemById(item.ceiling.systemId).name}
        </span>
      );
    }
    case 'attic': {
      const r = calc.attics.get(item.attic.id)!;
      const fr = r.grid.frame;
      return (
        <span className="muted small">
          {fmtNum(r.areaM2, 1)} m² zabudowy{r.hangers ? ` · ${r.hangers} ${fr.hanger ? 'wieszaków' : 'mocowań do krokwi'}` : ''} ·{' '}
          {ceilingSystemById(item.attic.systemId).name}
        </span>
      );
    }
  }
}

/** Obniżenie sufitu dużą liczbą – od niego zależy długość wieszaków przy zakupie */
function CeilingDrop({ c, calc }: { c: Ceiling; calc: ProjectCalc }) {
  const lv = calc.ceilings.get(c.id)?.levels;
  if (!lv) return null;
  const sys = ceilingSystemById(c.systemId);
  return (
    <div className="mt-drop">
      <div>
        <span className="mt-drop-num">{ceilingDropCm(lv)} cm</span>
        <span className="mt-drop-label">pod stropem</span>
      </div>
      <div>
        <span className="mt-drop-num">{fmtNum(lv.ceiling / 100)} m</span>
        <span className="mt-drop-label">wysokość pokoju po zabudowie</span>
      </div>
      {sys.kind !== 'point-fix' && lv.hangerGap > 0.5 && (
        <p className="small">Od profili do stropu zostaje ok. {Math.round(lv.hangerGap)} cm – do tej odległości dobierz wieszaki przy zakupie.</p>
      )}
    </div>
  );
}

/** Jedna zakładka elementu */
function ItemPart({ item, part, project, calc, contacts }: { item: Item; part: Part; project: Project; calc: ProjectCalc; contacts: ContactModel }) {
  switch (item.type) {
    case 'wall':
      return <WallParts item={item} part={part} project={project} req={calc.walls.get(item.wall.id)!.req} />;
    case 'lining':
      return (
        <LiningParts
          item={item}
          part={part}
          layout={liningLayout(project, item.wall, item.lining, contacts)}
          req={calc.linings.get(liningKey(item.wall.id, item.lining.side))!.req}
        />
      );
    case 'ceiling':
      return <CeilingParts c={item.ceiling} name={item.label} part={part} calc={calc} />;
    case 'attic':
      return <AtticParts a={item.attic} name={item.label} part={part} calc={calc} />;
  }
}

function WallParts({ item, part, project, req }: { item: Extract<Item, { type: 'wall' }>; part: Part; project: Project; req: Requirement }) {
  const w = item.wall;
  // req zmienia się też po zmianie długości płyt w ustawieniach aplikacji
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const l = useMemo(() => wallLayout(project, w, item.j), [project, w, item.j, req]);
  const sys = wallSystemById(w.systemId);
  if (part === 'frame') return <FramePart l={l} sys={sys} name={item.label} req={req} />;
  if (part === 'boards') return <BoardsPart l={l} sys={sys} name={item.label} />;
  // przekrój systemu + detale połączeń tej ściany
  const kinds = isLiningFrame(sys) ? [] : [...new Set([item.j.endA, item.j.endB].map((k) => JUNCTION_DETAIL[k]).filter((k): k is DetailKind => !!k))];
  const openings =
    sys.frame === 'glued' || sys.frame === 'point-fix'
      ? []
      : [...new Map(w.openings.map((o) => [`${o.kind}|${o.reinforced}`, { kind: o.kind, reinforced: o.reinforced, profile: sys.profile }])).values()];
  return (
    <>
      <h4>{sys.name}</h4>
      <WallSection sys={sys} board={boardById(w.boardId)} boarding={w} spacing={w.studSpacing} wool={wallInsulation(w, sys)} vapor={wallVapor(w)} />
      {(kinds.length > 0 || openings.length > 0) && (
        <>
          <h4>Połączenia i otwory tej ściany</h4>
          <div className="detail-grid">
            {kinds.map((k) => (
              <JunctionDetail key={k} kind={k} p={{ profile: sys.profile, layers: sys.layers, sides: sys.sides, boardColor: boardById(w.boardId).color }} />
            ))}
            {openings.map((o) => (
              <OpeningDetail key={`${o.kind}-${o.reinforced}`} {...o} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function LiningParts({ item, part, layout, req }: { item: Extract<Item, { type: 'lining' }>; part: Part; layout: WallLayout; req: Requirement }) {
  const sys = wallSystemById(item.lining.systemId);
  if (part === 'frame') return <FramePart l={layout} sys={sys} name={item.label} req={req} />;
  if (part === 'boards') return <BoardsPart l={layout} sys={sys} name={item.label} />;
  const w = liningAsWall(item.wall, item.lining);
  return (
    <>
      <h4>{sys.name}</h4>
      <WallSection sys={sys} board={boardById(w.boardId)} boarding={w} spacing={w.studSpacing} wool={wallInsulation(w, sys)} vapor={wallVapor(w)} />
    </>
  );
}

/** Nazwa łącznika ATLAS do legendy, np. „łącznik ATLAS M-System 3G L100” */
const fixerName = (sys: WallSystem) => `łącznik ATLAS M-System 3G ${(sys.fixer?.product ?? 'ATLAS_3G_L100').replace('ATLAS_3G_', '')}`;

/** Konstrukcja ściany albo okładziny: ruszt, łączniki, uchwyty, lista cięć */
function FramePart({ l, sys, name, req }: { l: WallLayout; sys: WallSystem; name: string; req: Requirement }) {
  const fromStart = (x: number) => Math.max(0, Math.round((x - l.frameStart) * 100));
  const what = l.frame === 'cd-lining' ? 'profili CD' : l.frame === 'hat-lining' ? 'profili kapeluszowych' : 'słupków';
  return (
    <>
      {l.frame === 'glued' ? (
        <p className="small">Płyty klejone do ściany na placki z kleju gipsowego – bez rusztu.</p>
      ) : l.frame === 'panel' ? (
        <p className="small">
          Bez słupków: {l.studLabel} {sys.panel?.edgeSides === 'all' ? 'po obwodzie (przy ścianach, posadzce i stropie)' : 'przy ścianach po obu stronach'}, kołki co{' '}
          {sys.panel?.anchorSpacing} cm. Płyty poziomo, każda w jednym kawałku od ściany do ściany; warstwy skręcone ze sobą, styki poziome warstw
          przesunięte o pół płyty.
        </p>
      ) : l.frame === 'point-fix' ? (
        <>
          <h4>Rozstaw łączników talerzykowych</h4>
          <WallFixersDrawing l={l} title={`${name} – łączniki ATLAS`} fixerName={fixerName(sys)} />
          {l.fixers && (
            <p className="small stud-list">
              <strong>Kolumny łączników od lewego końca (cm):</strong> {l.fixers.xs.map(fromStart).join(' · ')}
              <br />
              <strong>Rzędy od posadzki (cm):</strong> {l.fixers.ys.map((y) => Math.round(y * 100)).join(' · ')}
            </p>
          )}
        </>
      ) : (
        <>
          <WallFrameDrawing l={l} title={`${name} – konstrukcja`} />
          <p className="small stud-list">
            <strong>
              Osie {what} od końca profilu {l.trackLabel} po lewej (cm):
            </strong>{' '}
            {studAxesFromStart(l).join(' · ')}
          </p>
          {l.brackets && (
            <>
              <h4>{l.brackets.hat ? 'Kołki profili kapeluszowych' : 'Uchwyty ES'} – miejsca wiercenia</h4>
              <WallBracketsDrawing l={l} title={`${name} – ${l.brackets.hat ? 'kołki' : 'uchwyty ES'}`} />
              <p className="small stud-list">
                <strong>Wysokości {l.brackets.hat ? 'kołków' : 'uchwytów'} od posadzki (cm):</strong>{' '}
                {[...new Set(l.brackets.points.map((q) => Math.round(q.y * 100)))].sort((a, b) => a - b).join(' · ')}
              </p>
            </>
          )}
        </>
      )}
      {l.frame !== 'glued' && l.frame !== 'point-fix' && <CutTable req={req} title="Lista cięć profili" studs={isStudFrame(sys)} />}
    </>
  );
}

/** Rozkład płyt ściany albo okładziny; przy kilku stronach/warstwach – przełącznik, w druku wszystkie */
function BoardsPart({ l, sys, name, all }: { l: WallLayout; sys: WallSystem; name: string; all?: boolean }) {
  const [face, setFace] = useState(0);
  const label = (i: number) => faceName(l.faces[i], sys.sides, Math.max(...sideLayers(sys)), new Set(l.faces.map((q) => q.board)).size);
  return (
    <>
      {l.faces.length > 1 && !all && (
        <div className="seg mt-faces" role="tablist" aria-label="Okładzina">
          {l.faces.map((_, i) => (
            <button key={i} role="tab" aria-selected={face === i} className={face === i ? 'on' : ''} onClick={() => setFace(i)}>
              {label(i)}
            </button>
          ))}
        </div>
      )}
      {l.faces.map((f, i) =>
        all || i === face ? (
          <div key={i}>
            {l.faces.length > 1 && all && <h5>{label(i)}</h5>}
            <WallBoardsDrawing l={l} face={f} title={`${name} – ${label(i)}`} />
          </div>
        ) : null,
      )}
    </>
  );
}

function CeilingParts({ c, name, part, calc }: { c: Ceiling; name: string; part: Part; calc: ProjectCalc }) {
  const sys = ceilingSystemById(c.systemId);
  const r = calc.ceilings.get(c.id)!;
  if (part === 'frame')
    return sys.kind === 'point-fix' ? (
      <>
        <h4>Rozstaw łączników – rzut</h4>
        <CeilingFixersDrawing c={c} title={`${name} – łączniki`} />
        <p className="small">
          Płyta przykręcana do łączników ATLAS M-System 3G w siatce {sys.mainSpacing}×{sys.secondarySpacing} cm – bez profili, razem{' '}
          {ceilingFixerGrid(c, sys).points.length} łączników.
        </p>
      </>
    ) : (
      <>
        <h4>Ruszt – widok z dołu</h4>
        <CeilingGridDrawing c={c} title={`${name} – ruszt`} />
        <CutTable req={r.req} title="Lista cięć profili" />
      </>
    );
  if (part === 'boards') return <CeilingBoardsDrawing c={c} title={`${name} – płyty`} />;
  return (
    <>
      <h4>{sys.name}</h4>
      <CeilingSection sys={sys} board={boardById(c.boardId)} wool={ceilingInsulation(c)} levels={r.levels} vapor={ceilingVapor(c)} />
    </>
  );
}

function AtticParts({ a, name, part, calc }: { a: Attic; name: string; part: Part; calc: ProjectCalc }) {
  const r = calc.attics.get(a.id)!;
  const sys = ceilingSystemById(a.systemId);
  const fr = r.grid.frame;
  const low = name.toLowerCase();
  if (part === 'section')
    return (
      <>
        <h4>Przekrój poprzeczny</h4>
        <AtticSectionDrawing attic={a} grid={r.grid} title={`${name} – przekrój`} />
        {r.windows.list.map((x, k) => (
          <div key={x.w.id}>
            <h4>{windowLabel(x.w, k)} – przekrój glifów</h4>
            <AtticWindowSection
              attic={a}
              grid={r.grid}
              x={x}
              vapor={vaporBarrierOn(a.vaporBarrier, ceilingVaporSpec(sys))}
              title={`${name} – ${windowLabel(x.w, k).toLowerCase()}, przekrój`}
            />
          </div>
        ))}
      </>
    );
  if (part === 'boards')
    return (
      <>
        {r.grid.roof
          ? r.grid.roof.faces.map((g, k) => {
              const layers = r.boards.roof?.faces.find((b) => b.face === k)?.layers ?? [];
              // lico na wierzchu: najpierw warstwa widoczna, potem kolejne w stronę rusztu
              return [...layers].reverse().map((l) => (
                <div key={`${g.face.key}-${l.layer}`}>
                  <h4>
                    {k + 1}. {g.face.label}
                    {layers.length > 1 ? `, warstwa ${l.layer + 1}` : ''}
                  </h4>
                  <AtticRoofBoardsDrawing
                    attic={a}
                    grid={{ ...r.grid, roof: r.grid.roof! }}
                    index={k}
                    layer={l}
                    layers={layers.length}
                    title={`${name} – ${g.face.label.toLowerCase()} – płyty${layers.length > 1 ? ` warstwa ${l.layer + 1}` : ''}`}
                  />
                </div>
              ));
            })
          : r.grid.surfaces.map((g) => {
              const layers = r.boards.surfaces.find((b) => b.id === g.surface.id)?.layers ?? [];
              return [...layers].reverse().map((l) => (
                <div key={`${g.surface.id}-${l.layer}`}>
                  <h4>
                    {g.surface.label}
                    {layers.length > 1 ? `, warstwa ${l.layer + 1}` : ''}
                  </h4>
                  <AtticBoardsDrawing
                    attic={a}
                    g={g}
                    layer={l}
                    layers={layers.length}
                    title={`${name} – ${g.surface.label.toLowerCase()} – płyty${layers.length > 1 ? ` warstwa ${l.layer + 1}` : ''}`}
                  />
                </div>
              ));
            })}
        {r.walls.map((w, wi) =>
          [...w.layers].reverse().map((l) => (
            <div key={`${w.face.id}-${wi}-${l.layer}`}>
              <h4>
                {w.face.label}
                {w.layers.length > 1 ? `, warstwa ${l.layer + 1}` : ''}
              </h4>
              <AtticWallBoardsDrawing lay={w} layer={l.layer} title={`${name} – ${w.face.label.toLowerCase()} – płyty`} />
            </div>
          )),
        )}
      </>
    );
  return (
    <>
      {r.grid.roof && (
        <>
          <h4>Rzut – narożniki dachu i kosze</h4>
          <AtticRoofPlanDrawing attic={a} roof={r.grid.roof} title={`${name} – rzut`} />
          {r.grid.roof.faces.map((g, k) => (
            <div key={g.face.key}>
              <h4>
                {k + 1}. {g.face.label} – ruszt i punkty mocowania
              </h4>
              <AtticRoofFaceDrawing
                attic={a}
                grid={{ ...r.grid, roof: r.grid.roof! }}
                index={k}
                title={`${name} – ${g.face.label.toLowerCase()}`}
                windows={r.windows.list}
                maxHanger={sys.hangerSpacing || 100}
              />
            </div>
          ))}
        </>
      )}
      {!r.grid.roof &&
        r.grid.surfaces.map((g) => (
          <div key={g.surface.id}>
            <h4>{g.surface.label} – ruszt i punkty mocowania</h4>
            <AtticSurfaceDrawing attic={a} g={g} grid={r.grid} title={`${name} – ${g.surface.label.toLowerCase()}`} windows={r.windows.list} maxHanger={sys.hangerSpacing || 100} />
          </div>
        ))}
      {r.walls.map((w, wi) => (
        <div key={`${w.face.id}-${wi}`}>
          <h4>{w.face.label} – okładzina, ruszt i punkty mocowania</h4>
          <AtticWallFrameDrawing lay={w} title={`${low} – ${w.face.label.toLowerCase()} – ruszt`} />
        </div>
      ))}
      <p className="small">
        {fr.mount === 'between'
          ? 'Ruszt jest między krokwiami: elementy wzdłuż krokwi po obu stronach każdego pola, poprzeczki między nimi. Wymiary czerwone: osie krokwi od ściany szczytowej.'
          : `${fr.hanger ? 'Wieszaki mocuje się' : 'Ruszt przykręca się'} do krokwi (na suficie do jętek) w miejscach przecięcia z elementami rusztu. Wymiary czerwone: osie krokwi z mocowaniem od ściany szczytowej.`}{' '}
        Wymiary niebieskie: elementy rusztu od dolnej krawędzi płaszczyzny, mierzone po licu zabudowy.
      </p>
      <CutTable req={r.req} title="Lista cięć profili" />
    </>
  );
}

/** Wydruk: wszystkie elementy z kolejnością prac, wszystkimi rysunkami i zestawieniem materiałów */
function PrintAll({ items, project, calc, contacts }: { items: Item[]; project: Project; calc: ProjectCalc; contacts: ContactModel }) {
  return (
    <div className="print-only">
      <div className="print-head">
        <h1>{project.name}</h1>
        <p>Rysunki montażowe i zestawienie materiałów · {new Date().toLocaleDateString('pl-PL')} · Rigipsiarz</p>
      </div>
      {items.map((item) => (
        <section key={item.key} className="card sheet">
          <header className="sheet-head">
            <h3>{item.label}</h3>
            <ItemSummary item={item} project={project} calc={calc} contacts={contacts} />
          </header>
          {item.type === 'ceiling' && <CeilingDrop c={item.ceiling} calc={calc} />}
          <h4>Kolejność prac</h4>
          <ol className="mt-print-steps">
            {stepsOf(item).map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ol>
          {partsOf(item).map((p) => (
            <PrintPart key={p} title={PART_LABEL[p]}>
              {p === 'boards' && (item.type === 'wall' || item.type === 'lining') ? (
                <BoardsPart
                  l={item.type === 'wall' ? wallLayout(project, item.wall, item.j) : liningLayout(project, item.wall, item.lining, contacts)}
                  sys={wallSystemById(item.type === 'wall' ? item.wall.systemId : item.lining.systemId)}
                  name={item.label}
                  all
                />
              ) : (
                <ItemPart item={item} part={p} project={project} calc={calc} contacts={contacts} />
              )}
            </PrintPart>
          ))}
        </section>
      ))}
      <section className="card sheet materials-sheet">
        <header className="sheet-head">
          <h3>Zestawienie materiałów</h3>
          <span className="muted small">
            {project.settings.wasteEnabled ? `Z zapasem ${project.settings.waste}% na płyty, wkręty, taśmy, masę i wełnę` : 'Bez zapasu'} · profile z rozkroju
          </span>
        </header>
        <MaterialsTable lines={calc.total} />
      </section>
    </div>
  );
}

function PrintPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-print-part">
      <h4 className="mt-print-title">{title}</h4>
      {children}
    </div>
  );
}

function MaterialsTable({ lines }: { lines: MaterialLine[] }) {
  return (
    <table className="materials-table">
      <thead>
        <tr>
          <th>Materiał</th>
          <th className="num">Ilość</th>
          <th>Uwagi</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.key}>
            <td>{l.name}</td>
            <td className="num">
              <strong>{l.packs ? `${l.packs} ${unitLabel(l.packs, l.packUnit ?? '')}` : `${fmtQty(l.qty)} ${l.unit}`}</strong>
              {l.packs ? <span className="muted small"> ({fmtQty(l.qty)} {l.unit})</span> : null}
            </td>
            <td className="muted small">{l.note ?? ''}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
