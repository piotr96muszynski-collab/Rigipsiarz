import { useEffect, useMemo, useRef, useState } from 'react';
import { useBack } from './back';
import {
  BOARDS,
  CEILING_KIND_LABEL,
  WALL_CATEGORY_LABEL,
  WALL_FRAME_LABEL,
  allCeilingSystems,
  allWallSystems,
  boardById,
  layerBoards,
  ceilingMaxSpan,
  PRODUCTS,
  customSystems,
  type Board,
  type CeilingKind,
  type CeilingSystem,
  type CustomCatalog,
  type HangerType,
  type Maker,
  type RefLine,
  type StudSpacing,
  type SystemVariant,
  MAKER_LABEL,
  isHungCeiling,
  type WallCategory,
  type WallFrame,
  type WallSystem,
  wallStudLabel,
  wallFrameDepth,
  wallBoardsMm,
} from '../catalog/rigips';
import type { PointFixer } from '../catalog/atlas';
import { REF_CEILING, REF_WALL, ceilingConsumption, wallConsumption, type ConsumptionLine } from '../calc/materials';
import { isAtticSystem, makerOf } from '../calc/recommend';
import { ATTIC_FRAME_KIND_LABEL, atticFrameKind, type AtticFrameKind } from '../calc/attic';
import { uid } from '../model/factory';
import { Picker, type PickOption } from './Picker';
import { fmtNum } from './wallStyle';
import { SourceBadge, fold } from './SystemSelect';
import { boardGroups } from '../catalog/systemLabel';
import { num, systemsCount } from './systemWords';
import './systems.css';

interface Props {
  onClose: () => void;
  /** Zapisuje listę systemów własnych (IndexedDB) */
  onSave: (c: CustomCatalog) => void;
}

type Tab = 'walls' | 'ceilings' | 'attics' | 'boards';
type Draft = { type: 'wall'; sys: WallSystem } | { type: 'ceiling'; sys: CeilingSystem };
type Open = { type: 'wall'; sys: WallSystem } | { type: 'ceiling'; sys: CeilingSystem };

const TABS: [Tab, string][] = [
  ['walls', 'Ściany'],
  ['ceilings', 'Sufity'],
  ['attics', 'Poddasza'],
  ['boards', 'Płyty'],
];

export function CatalogView({ onClose, onSave }: Props) {
  const [tab, setTab] = useState<Tab>('walls');
  const [open, setOpen] = useState<Open | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const listScroll = useRef(0);
  useBack(!!open && !draft, () => setOpen(null));
  useBack(!!draft, () => setDraft(null));

  // po powrocie ze szczegółów lista wraca w to samo miejsce
  useEffect(() => {
    if (open || draft) window.scrollTo(0, 0);
    else window.scrollTo(0, listScroll.current);
  }, [open, draft]);
  const show = (o: Open) => {
    listScroll.current = window.scrollY;
    setOpen(o);
  };

  const saveWall = (s: WallSystem) => {
    const c = customSystems();
    const walls = c.walls.some((x) => x.id === s.id) ? c.walls.map((x) => (x.id === s.id ? s : x)) : [...c.walls, s];
    onSave({ ...c, walls });
    setDraft(null);
    setOpen({ type: 'wall', sys: s });
  };
  const saveCeiling = (s: CeilingSystem) => {
    const c = customSystems();
    const ceilings = c.ceilings.some((x) => x.id === s.id) ? c.ceilings.map((x) => (x.id === s.id ? s : x)) : [...c.ceilings, s];
    onSave({ ...c, ceilings });
    setDraft(null);
    setOpen({ type: 'ceiling', sys: s });
  };
  const remove = (id: string) => {
    if (!confirm('Usunąć system własny? Elementy, które go używają, przełączą się na system domyślny.')) return;
    const c = customSystems();
    onSave({ walls: c.walls.filter((x) => x.id !== id), ceilings: c.ceilings.filter((x) => x.id !== id) });
    setOpen(null);
  };

  const fromWall = (s: WallSystem, edit = false) =>
    setDraft({
      type: 'wall',
      sys: { ...s, id: edit ? s.id : `U-W-${uid()}`, code: undefined, name: edit ? s.name : `${s.name} – własny`, custom: true, basic: undefined, reference: undefined, source: { label: 'System własny użytkownika' } },
    });
  const fromCeiling = (s: CeilingSystem, edit = false) =>
    setDraft({
      type: 'ceiling',
      sys: { ...s, id: edit ? s.id : `U-S-${uid()}`, code: undefined, name: edit ? s.name : `${s.name} – własny`, custom: true, basic: undefined, reference: undefined, source: { label: 'System własny użytkownika' } },
    });

  const back = draft ? () => setDraft(null) : open ? () => setOpen(null) : onClose;
  const title = draft ? 'System własny' : open ? (open.type === 'wall' ? 'System ściany' : isAtticSystem(open.sys) ? 'System poddasza' : 'System sufitu') : 'Katalog systemów';

  return (
    <div className="catalog cat2">
      <header className="topbar cat2-top">
        <button className="icon-btn" onClick={back} aria-label="Wróć">
          <svg viewBox="0 0 24 24" aria-hidden>
            <path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <h1 className="topbar-title">{title}</h1>
      </header>

      {draft ? (
        draft.type === 'wall' ? (
          <WallEditor initial={draft.sys} onSave={saveWall} onCancel={() => setDraft(null)} />
        ) : (
          <CeilingEditor initial={draft.sys} onSave={saveCeiling} onCancel={() => setDraft(null)} />
        )
      ) : open ? (
        open.type === 'wall' ? (
          <SystemPage
            {...wallPage(open.sys)}
            onCopy={() => fromWall(open.sys)}
            onEdit={open.sys.custom ? () => fromWall(open.sys, true) : undefined}
            onRemove={open.sys.custom ? () => remove(open.sys.id) : undefined}
          />
        ) : (
          <SystemPage
            {...ceilingPage(open.sys)}
            onCopy={() => fromCeiling(open.sys)}
            onEdit={open.sys.custom ? () => fromCeiling(open.sys, true) : undefined}
            onRemove={open.sys.custom ? () => remove(open.sys.id) : undefined}
          />
        )
      ) : (
        <>
          <nav className="cat2-tabs" role="tablist" aria-label="Rodzaj">
            {TABS.map(([id, l]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
                {l}
              </button>
            ))}
          </nav>
          <div className="cat2-body">
            {tab === 'boards' ? (
              <BoardList />
            ) : (
              <>
                <p className="cat2-intro">
                  Systemy z kart producentów: Rigips, Knauf, Norgips, Siniat i ATLAS. Stuknij system, żeby zobaczyć budowę, odmiany i zużycie materiałów na 1 m². Na
                  podstawie każdego zrobisz system własny.
                </p>
                {tab === 'walls' && <SystemsList key="w" groups={wallGroups()} onOpen={(s) => show({ type: 'wall', sys: s })} />}
                {tab === 'ceilings' && <SystemsList key="c" groups={ceilingGroups(false)} onOpen={(s) => show({ type: 'ceiling', sys: s })} />}
                {tab === 'attics' && <SystemsList key="a" groups={ceilingGroups(true)} onOpen={(s) => show({ type: 'ceiling', sys: s })} />}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Listy
// ---------------------------------------------------------------------------

function wallGroups(): [string, WallSystem[]][] {
  const all = allWallSystems();
  const cats = Object.keys(WALL_CATEGORY_LABEL) as WallCategory[];
  return [...cats.map((c) => [WALL_CATEGORY_LABEL[c], all.filter((s) => s.category === c && !s.custom)] as [string, WallSystem[]]), ['Systemy własne', all.filter((s) => s.custom)]];
}

function ceilingGroups(attic: boolean): [string, CeilingSystem[]][] {
  const all = allCeilingSystems().filter((s) => isAtticSystem(s) === attic);
  const own: [string, CeilingSystem[]] = ['Systemy własne', all.filter((s) => s.custom)];
  if (attic) {
    const kinds = Object.keys(ATTIC_FRAME_KIND_LABEL) as AtticFrameKind[];
    return [...kinds.map((k) => [ATTIC_FRAME_KIND_LABEL[k], all.filter((s) => !s.custom && atticFrameKind(s) === k)] as [string, CeilingSystem[]]), own];
  }
  const kinds = Object.keys(CEILING_KIND_LABEL) as CeilingKind[];
  return [...kinds.map((k) => [CEILING_KIND_LABEL[k], all.filter((s) => s.kind === k && !s.custom)] as [string, CeilingSystem[]]), own];
}

type Listed = WallSystem | CeilingSystem;

/** Najlepsze wartości z odmian karty: ogień, akustyka, wysokość */
function best(s: Listed) {
  const v = s.variants ?? [];
  const max = (k: 'fire' | 'ra1' | 'maxHeight') => Math.max(0, ...v.map((x) => x[k] ?? 0)) || undefined;
  const wallH = 'maxHeight' in s && s.maxHeight ? Math.max(...Object.values(s.maxHeight)) : undefined;
  return { fire: max('fire'), ra1: max('ra1'), height: max('maxHeight') ?? wallH };
}

/** Krótki opis w wierszu listy: producent i numer, ogień, wyciszenie */
function rowFacts(s: Listed): string {
  const b = best(s);
  const codes = [...new Set([s.code, ...(s.variants ?? []).map((v) => v.code)].filter(Boolean))];
  return [
    s.custom ? '' : `${MAKER_LABEL[makerOf(s)]}${codes[0] ? ` ${codes[0]}${codes.length > 1 ? ` +${codes.length - 1}` : ''}` : ''}`,
    b.height && `do ${num(b.height / 100)} m`,
    b.fire && `ogień do ${b.fire} min`,
    b.ra1 && `wycisza do ${b.ra1} dB`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Lista systemów w grupach: najczęściej używane od razu, pozostałe po rozwinięciu.
 * Wyszukiwarka (nazwa, producent albo numer systemu, także numery odmian) i filtr producenta.
 */
function SystemsList<T extends Listed>({ groups, onOpen }: { groups: [string, T[]][]; onOpen: (s: T) => void }) {
  const [query, setQuery] = useState('');
  const [maker, setMaker] = useState<Maker | 'all'>('all');
  const [rest, setRest] = useState(false);
  const all = groups.flatMap(([, l]) => l);
  const makers = [...new Set(all.filter((s) => !s.custom).map((s) => makerOf(s)))];
  const q = fold(query.trim());
  const match = (s: T) =>
    (maker === 'all' || s.custom || makerOf(s) === maker) &&
    (!q || fold(`${s.name} ${MAKER_LABEL[makerOf(s)]} ${s.code ?? ''} ${(s.variants ?? []).map((v) => v.code ?? '').join(' ')}`).includes(q));
  const filtering = !!q || maker !== 'all';
  const sections = (pick: (s: T) => boolean) =>
    groups
      .map(([g, l]) => [g, l.filter((s) => match(s) && pick(s))] as [string, T[]])
      .filter(([, l]) => l.length)
      .map(([g, l]) => (
        <section key={g} className="cat2-group">
          <h3>{g}</h3>
          {l.map((s) => (
            <button key={s.id} type="button" className="sys2-row" onClick={() => onOpen(s)}>
              <span>
                <span className="sys2-row-name">
                  {s.name} <SourceBadge approx={s.source.approx} custom={s.custom} quiet />
                </span>
                <small>{rowFacts(s)}</small>
              </span>
              <svg className="sys2-ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 5l7 7-7 7" />
              </svg>
            </button>
          ))}
        </section>
      ));
  const shown = all.filter(match).length;
  const otherCount = all.filter((s) => match(s) && !s.basic && !s.custom).length;
  return (
    <>
      <div className="sys2-filter cat2-filter">
        <label className="sys2-search">
          <svg className="sys2-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <path d="M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20" />
          </svg>
          <input type="search" placeholder="Szukaj: nazwa, producent, numer (np. 3.40.05)" aria-label="Szukaj systemu" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {makers.length > 1 && (
          <div className="sys2-chips" role="radiogroup" aria-label="Producent">
            {(['all', ...makers] as (Maker | 'all')[]).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={maker === m} className={maker === m ? 'on' : ''} onClick={() => setMaker(m)}>
                {m === 'all' ? 'Wszyscy' : MAKER_LABEL[m]}
              </button>
            ))}
          </div>
        )}
      </div>
      {filtering ? (
        <>
          <div className="sys2-count">{shown ? systemsCount(shown) : `Brak systemu pasującego do „${query}”.`}</div>
          {sections(() => true)}
        </>
      ) : (
        <>
          <h2 className="sys2-part">Najczęściej używane</h2>
          {sections((s) => !!s.basic || !!s.custom)}
          {otherCount > 0 && (
            <button type="button" className="sys2-part sys2-toggle" aria-expanded={rest} onClick={() => setRest(!rest)}>
              <span>
                Pozostałe <small>{systemsCount(otherCount)}</small>
              </span>
              <svg className="sys2-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                <path d={rest ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
              </svg>
            </button>
          )}
          {rest && sections((s) => !s.basic && !s.custom)}
        </>
      )}
    </>
  );
}

/** Płyty wszystkich producentów, w grupach */
function BoardList() {
  const makers = [...new Set(BOARDS.map((b) => b.maker ?? 'rigips'))] as Maker[];
  const groups: [string, Board[]][] = [
    ...makers.map((m) => [`Płyty ${MAKER_LABEL[m]}`, BOARDS.filter((b) => !b.custom && (b.maker ?? 'rigips') === m)] as [string, Board[]]),
    ['Płyty własne', BOARDS.filter((b) => b.custom)],
  ];
  return (
    <>
      <p className="cat2-intro">Kolor paska jak na budowie: szara zwykła, zielona do łazienki, różowa ogniochronna. Długości w sklepach mogą się różnić.</p>
      {groups
        .filter(([, l]) => l.length)
        .map(([g, l]) => (
          <section key={g} className="cat2-group">
            <h3>
              {g} <small>{l.length}</small>
            </h3>
            <ul className="cat2-boards">
              {l.map((b) => (
                <li key={b.id}>
                  <span className="cat2-swatch" style={{ background: b.color }} aria-hidden />
                  <div>
                    <strong>{b.name}</strong>
                    <div className="cat2-board-facts">
                      {b.type} · {fmtNum(b.thickness, 1).replace(/,0$/, '')} mm · {b.width} × {b.lengths.join(' / ')} cm
                    </div>
                    {b.description && <div className="cat2-board-desc">{b.description}</div>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Strona systemu
// ---------------------------------------------------------------------------

/** Opis łącznika ATLAS: zestaw, przedłużka i zakres odstępu płyty od podłoża */
function fixerLabel(f: PointFixer | undefined): string {
  if (!f) return 'ATLAS M-SYSTEM 3G L100';
  const ext = f.extension ? ` + ${PRODUCTS[f.extension]?.name.split(' – ')[0] ?? f.extension}` : '';
  return `${PRODUCTS[f.product]?.name.split(' – ')[0] ?? f.product}${ext}, odstęp ${f.standoff[0]}–${f.standoff[1]} mm, zestaw 21 szt. (z kołkami i wkrętami)`;
}

function wallParams(s: WallSystem): [string, string][] {
  return [
    ['Ruszt', WALL_FRAME_LABEL[s.frame]],
    ...(s.frame === 'glued' || s.frame === 'point-fix'
      ? []
      : s.frame === 'panel'
        ? ([
            ['Profil', `${wallStudLabel(s)} ${s.panel?.edgeSides === 'all' ? 'po obwodzie (ściany, posadzka, strop)' : 'przy ścianach po obu stronach'}, kołki co ${s.panel?.anchorSpacing} cm`],
            ['Maks. szerokość', `${fmtNum((s.panel?.maxWidth ?? 0) / 100)} m (płyta w jednym kawałku od ściany do ściany)`],
          ] as [string, string][])
        : ([['Profil', s.frame === 'cd-lining' ? 'CD 60 / UD 30' : s.frame === 'hat-lining' ? 'kapeluszowy 15/48, bez UD' : `${wallStudLabel(s)} / UW ${s.profile}`]] as [string, string][])),
    ...(s.sideB?.length && s.sides === 2
      ? ([
          ['Płyty strony A', layerBoards(s, s.defaultBoard).map((id) => boardById(id).name).join(' + ') + ' (od rusztu)'],
          ['Płyty strony B', s.sideB.map((id) => boardById(id).name).join(' + ') + ' (od rusztu)'],
        ] as [string, string][])
      : ([['Płyty', `${boardGroups(s).map((g) => `${g.n}× ${boardById(g.id).name}`).join(' + ')}${s.sides === 2 ? ', obustronnie' : ', jednostronnie'}`]] as [string, string][])),
    ...(s.frame === 'glued' || s.frame === 'point-fix' || s.frame === 'panel' ? [] : ([['Rozstaw profili', `${s.studSpacing} cm`]] as [string, string][])),
    ...(s.frame === 'point-fix'
      ? ([
          ['Łącznik', fixerLabel(s.fixer)],
          ['Siatka łączników', `${s.studSpacing}×${s.pointSpacing ?? 50} cm`],
        ] as [string, string][])
      : []),
    ...(s.bracketSpacing
      ? ([
          s.frame === 'hat-lining'
            ? ['Mocowanie', `${PRODUCTS[s.anchor ?? 'KOLEK']?.name ?? 'kołki'} w dwóch rzędach, w rzędzie max co ${s.bracketSpacing} cm`]
            : ['Uchwyty ES', `co ${s.bracketSpacing} cm`],
        ] as [string, string][])
      : []),
    ...(s.maxHeight
      ? ([
          [
            'Maks. wysokość',
            Object.entries(s.maxHeight)
              .map(([sp, h]) => `${fmtNum(h / 100)} m przy ${sp} cm`)
              .join(', '),
          ],
        ] as [string, string][])
      : []),
    ...(s.fire ? ([['Ogień', s.fire]] as [string, string][]) : []),
    ...(s.acoustic ? ([['Akustyka', s.acoustic]] as [string, string][]) : []),
  ];
}

const HANGER_LABEL: Record<HangerType, string> = {
  noniusz: 'wieszaki noniuszowe',
  es: 'uchwyty bezpośrednie ES',
  elastic: 'uchwyty elastyczne',
  attic: 'wieszaki do poddaszy',
  hat: 'dyble wprost przez profil kapeluszowy',
};

function ceilingParams(s: CeilingSystem): [string, string][] {
  const innerN = s.innerBoard ? Math.min(s.layers - 1, s.innerLayers ?? s.layers - 1) : 0;
  const out: [string, string][] = [
    ['Płyty', innerN ? `${innerN}× ${boardById(s.innerBoard!).name} (od rusztu) + ${s.layers - innerN}× ${boardById(s.defaultBoard).name}` : `${s.layers}× ${boardById(s.defaultBoard).name}`],
  ];
  if (s.profiles) {
    out.push(['Ruszt', s.profiles.label]);
    out.push(['Profile główne (górne)', `co ${s.mainSpacing} cm`]);
    out.push(['Profile nośne (dolne)', `co ${s.secondarySpacing} cm`]);
    out.push(['Zawiesia', `kątownik cięty na długość zwieszenia, co ${s.hangerSpacing} cm`]);
  } else if (s.kind === 'two-level' || s.kind === 'one-level') {
    out.push(['Profile nośne CD 60', `co ${s.mainSpacing} cm`]);
    out.push(['Profile montażowe CD 60', `co ${s.secondarySpacing} cm`]);
    out.push(['Wieszaki', `${HANGER_LABEL[s.hangerType ?? 'noniusz']} co ${s.hangerSpacing} cm`]);
  } else if (s.atticFrame) {
    const fr = s.atticFrame;
    const name = fr.profileLabel.charAt(0).toUpperCase() + fr.profileLabel.slice(1);
    if (fr.carrier) {
      const c = fr.carrier;
      out.push([c.label.charAt(0).toUpperCase() + c.label.slice(1), `pod każdą krokwią (krokwie co max ${c.maxSpacing} cm)${c.cross ? `, ${c.crossLabel ?? 'łącznik krzyżowy'} na skrzyżowaniach` : ''}`]);
    }
    out.push([name, `${fr.carrier ? 'w poprzek krokwi ' : ''}co ${s.secondarySpacing} cm`]);
    out.push([
      'Mocowanie',
      fr.mount === 'hanger' ? `${fr.hangerLabel} co max ${s.hangerSpacing} cm` : fr.mount === 'direct' ? `wprost do krokwi, co max ${s.hangerSpacing} cm` : 'między krokwiami – więźba widoczna',
    ]);
    if (fr.battens) out.push(['Łaty', fr.battens.map((b) => `${b.size} mm do ${b.maxFix} cm`).join(' · ')]);
  } else if (s.kind === 'direct' && s.hangerType === 'hat') {
    out.push(['Profile kapeluszowe 15/48', `co ${s.secondarySpacing} cm, wprost na stropie, bez UD`]);
    out.push(['Mocowanie', `dyble w dwóch rzędach (na obu półkach), w rzędzie max co ${s.hangerSpacing} cm`]);
  } else if (s.kind === 'direct' || s.kind === 'parallel') {
    out.push(['Profile CD 60', `co ${s.secondarySpacing} cm`]);
    out.push(['Mocowanie', `${HANGER_LABEL[s.hangerType ?? 'es']} co ${s.hangerSpacing} cm`]);
  } else if (s.kind === 'ua-span') {
    out.push(['Profile UA 50', `co ${s.mainSpacing} cm, oparte na ścianach`]);
    out.push(['Profile CD 60', `co ${s.secondarySpacing} cm`]);
  } else if (s.kind === 'point-fix') {
    out.push(['Łącznik', fixerLabel(s.fixer)]);
    out.push(['Siatka łączników', `${s.mainSpacing}×${s.secondarySpacing} cm`]);
  } else {
    out.push([`Profile CW ${s.profile}`, `co ${s.secondarySpacing} cm, w UW przy ścianach`]);
  }
  const span = ceilingMaxSpan(s);
  if (span) out.push(['Maks. rozpiętość', `${fmtNum(span / 100)} m`]);
  if (s.kind !== 'point-fix') out.push(['Wkręty', `zewn. ${fmtNum(s.screwsOuter, 1)} szt./m²${s.layers > 1 ? `, wewn. ${fmtNum(s.screwsInner, 1)} szt./m²` : ''}`]);
  if (s.fire) out.push(['Ogień', s.fire]);
  return out;
}

interface PageData {
  name: string;
  code?: string;
  custom?: boolean;
  variants?: SystemVariant[];
  maker: Maker;
  info: string;
  /** Duże liczby na górze: wysokość, ogień, wyciszenie, grubość */
  tiles: [string, string][];
  params: [string, string][];
  consumption: () => ConsumptionLine[];
  /** Element wzorcowy, na którym liczone jest zużycie */
  refNote: string;
  reference?: RefLine[];
  source: { label: string; url?: string; approx?: boolean };
}

function wallPage(s: WallSystem): PageData {
  const b = best(s);
  const thick = s.variants?.find((v) => v.thickness)?.thickness ?? wallFrameDepth(s) + wallBoardsMm(s, { boardId: s.defaultBoard });
  return {
    name: s.name,
    code: s.code,
    custom: s.custom,
    variants: s.variants,
    maker: makerOf(s),
    info: s.info,
    tiles: [
      ...(b.height ? ([['Wysokość do', `${num(b.height / 100)} m`]] as [string, string][]) : []),
      ...(b.fire ? ([['Ogień do', `${b.fire} min`]] as [string, string][]) : []),
      ...(b.ra1 ? ([['Wycisza do', `${b.ra1} dB`]] as [string, string][]) : []),
      ['Grubość', `${num(thick / 10, 1)} cm`],
    ],
    params: wallParams(s),
    consumption: () => wallConsumption(s),
    refNote: `ściana ${REF_WALL.lengthCm / 100} × ${fmtNum(REF_WALL.heightCm / 100)} m`,
    reference: s.reference,
    source: s.source,
  };
}

function ceilingPage(s: CeilingSystem): PageData {
  const b = best(s);
  const span = ceilingMaxSpan(s);
  const thick = s.variants?.find((v) => v.thickness)?.thickness;
  return {
    name: s.name,
    code: s.code,
    custom: s.custom,
    variants: s.variants,
    maker: makerOf(s),
    info: s.info,
    tiles: [
      ...(span ? ([['Rozpiętość do', `${num(span / 100)} m`]] as [string, string][]) : []),
      ...(b.fire ? ([['Ogień do', `${b.fire} min`]] as [string, string][]) : []),
      ['Płyty', `${s.layers} ${s.layers === 1 ? 'warstwa' : 'warstwy'}`],
      ...(thick ? ([['Zabudowa od', `${num(thick / 10, 1)} cm`]] as [string, string][]) : []),
    ],
    params: ceilingParams(s),
    consumption: () => ceilingConsumption(s),
    refNote: `sufit ${REF_CEILING.lengthCm / 100} × ${REF_CEILING.widthCm / 100} m`,
    reference: s.reference,
    source: s.source,
  };
}

/** Odmiany z karty producenta: numer systemu, płyta, słupki, wysokość, EI, akustyka */
function VariantTable({ variants, maker }: { variants: SystemVariant[]; maker: Maker }) {
  const has = (k: keyof SystemVariant) => variants.some((v) => v[k] !== undefined);
  return (
    <div className="variants-scroll">
      <table className="consumption">
        <thead>
          <tr>
            {has('code') && <th scope="col">{MAKER_LABEL[maker]}</th>}
            <th scope="col">Płyta</th>
            {has('studSpacing') && <th scope="col">Słupki</th>}
            {has('maxHeight') && <th scope="col">Maks. wys.</th>}
            {has('fire') && <th scope="col">EI</th>}
            {has('ra1') && <th scope="col">RA1</th>}
            {has('rw') && <th scope="col">Rw</th>}
            {has('wool') && <th scope="col">Wełna</th>}
            {has('thickness') && <th scope="col">Grubość</th>}
          </tr>
        </thead>
        <tbody>
          {variants.map((v, i) => (
            <tr key={i} title={v.label}>
              {has('code') && <td>{v.code ?? '–'}</td>}
              <td>
                {v.board ? boardById(v.board).short : v.label}
                {v.innerBoards?.length ? ` + ${v.innerBoards.map((b) => boardById(b).short).join(' / ')}` : ''}
              </td>
              {has('studSpacing') && <td>{v.studSpacing ? `${v.doubleStuds ? '2× ' : ''}co ${v.studSpacing} cm` : '–'}</td>}
              {has('maxHeight') && <td>{v.maxHeight ? `${fmtNum(v.maxHeight / 100)} m` : '–'}</td>}
              {has('fire') && <td>{v.fire ? `EI ${v.fire}` : '–'}</td>}
              {has('ra1') && <td>{v.ra1 ? `${v.ra1} dB` : '–'}</td>}
              {has('rw') && <td>{v.rw ? `${v.rw} dB` : '–'}</td>}
              {has('wool') && <td>{v.wool === undefined ? '–' : v.wool === 0 ? 'bez' : `${v.wool} mm`}</td>}
              {has('thickness') && <td>{v.thickness ? `${fmtNum(v.thickness)} mm` : '–'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SystemPage(props: PageData & { onCopy: () => void; onEdit?: () => void; onRemove?: () => void }) {
  const lines = useMemo(() => props.consumption(), [props]);
  const refFor = (l: ConsumptionLine) => props.reference?.find((r) => r.product === l.key || (l.key.startsWith('board:') && /^Płyt/.test(r.label)));
  const unmatched = props.reference?.filter((r) => !lines.some((l) => refFor(l) === r)) ?? [];
  return (
    <article className="cat2-page">
      <header className="cat2-page-head">
        <h2>{props.name}</h2>
        <div className="cat2-chips">
          {!props.custom && <span className="cat2-maker">{MAKER_LABEL[props.maker]}</span>}
          {props.code && <span className="badge">{props.code}</span>}
          <SourceBadge approx={props.source.approx} custom={props.custom} />
        </div>
        {props.info && <p>{props.info}</p>}
      </header>
      <div className="cat2-tiles">
        {props.tiles.map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>

      <section className="cat2-sec">
        <h3>Budowa</h3>
        <dl className="params">
          {props.params.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      {props.variants?.length ? (
        <section className="cat2-sec">
          <h3>
            Odmiany z karty <small>{props.variants.length}</small>
          </h3>
          <VariantTable variants={props.variants} maker={props.maker} />
        </section>
      ) : null}

      <section className="cat2-sec">
        <h3>Zużycie na 1 m²</h3>
        <p className="cat2-note">Liczone przez aplikację na wzorcowym elemencie ({props.refNote}), bez zapasu. „Karta” – wartość producenta, jeśli ją podaje.</p>
        <table className="consumption">
          <thead>
            <tr>
              <th scope="col">Materiał</th>
              <th scope="col">Aplikacja</th>
              {props.reference && <th scope="col">Karta</th>}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => {
              const r = refFor(l);
              return (
                <tr key={l.key}>
                  <td>{l.name}</td>
                  <td>
                    {fmtNum(l.qty)} {l.unit}
                  </td>
                  {props.reference && <td>{r ? `${fmtNum(r.qty)} ${r.unit}` : '–'}</td>}
                </tr>
              );
            })}
            {unmatched.map((r) => (
              <tr key={r.label} className="muted">
                <td>{r.label}</td>
                <td>–</td>
                <td>
                  {fmtNum(r.qty)} {r.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <p className="cat2-source">
        Źródło:{' '}
        {props.source.url ? (
          <a href={props.source.url} target="_blank" rel="noreferrer">
            {props.source.label}
          </a>
        ) : (
          props.source.label
        )}
        {props.source.approx && <span> · wartości orientacyjne</span>}
      </p>
      <div className="cat2-actions">
        <button className="btn" onClick={props.onCopy}>
          Zrób własny na jego podstawie
        </button>
        {props.onEdit && (
          <button className="btn" onClick={props.onEdit}>
            Edytuj
          </button>
        )}
        {props.onRemove && (
          <button className="btn ghost danger" onClick={props.onRemove}>
            Usuń
          </button>
        )}
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Edytory systemów własnych
// ---------------------------------------------------------------------------

function NumField({ id, label, unit, value, min, max, step = 1, onChange }: { id: string; label: string; unit: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-unit">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => {
            const v = Number(e.target.value.replace(',', '.'));
            if (Number.isFinite(v)) onChange(Math.max(min, Math.min(max, v)));
          }}
        />
        <span className="unit">{unit}</span>
      </div>
    </div>
  );
}

const PROFILE_OPTIONS: PickOption<50 | 75 | 100>[] = [
  { value: 50, label: '50 mm' },
  { value: 75, label: '75 mm' },
  { value: 100, label: '100 mm' },
];
const SPACING_OPTIONS: PickOption<StudSpacing>[] = [
  { value: 60, label: '60 cm' },
  { value: 40, label: '40 cm' },
  { value: 30, label: '30 cm' },
];

function BoardSelect({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>Płyta</label>
      <Picker id={id} label="Płyta" value={value} options={BOARDS.map((b) => ({ value: b.id, label: b.name, hint: b.description }))} onChange={onChange} />
    </div>
  );
}

function WallEditor({ initial, onSave, onCancel }: { initial: WallSystem; onSave: (s: WallSystem) => void; onCancel: () => void }) {
  const [s, setS] = useState(initial);
  const set = (p: Partial<WallSystem>) => setS((x) => ({ ...x, ...p }));
  const maxH = s.maxHeight?.[s.studSpacing] ?? 0;
  const preview = useMemo(() => wallConsumption(s), [s]);
  return (
    <form
      className="card editor"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...s, info: s.info || 'System własny' });
      }}
    >
      <div className="field">
        <label htmlFor="ew-name">Nazwa</label>
        <input id="ew-name" value={s.name} onChange={(e) => set({ name: e.target.value })} required />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ew-cat">Rodzaj</label>
          <Picker
            id="ew-cat"
            label="Rodzaj"
            value={s.category}
            mode="sheet"
            options={(Object.keys(WALL_CATEGORY_LABEL) as WallCategory[]).map((c) => ({ value: c, label: WALL_CATEGORY_LABEL[c] }))}
            onChange={(v) => set({ category: v })}
          />
        </div>
        <div className="field">
          <label htmlFor="ew-frame">Ruszt</label>
          <Picker
            id="ew-frame"
            label="Ruszt"
            value={s.frame}
            mode="sheet"
            options={(Object.keys(WALL_FRAME_LABEL) as WallFrame[]).filter((f) => f !== 'panel').map((f) => ({ value: f, label: WALL_FRAME_LABEL[f] }))}
            onChange={(v) => set({ frame: v })}
          />
        </div>
      </div>
      <div className="grid-3">
        {s.frame !== 'cd-lining' && s.frame !== 'glued' && s.frame !== 'point-fix' && s.frame !== 'hat-lining' && (
          <div className="field">
            <label htmlFor="ew-prof">Profil CW/UW</label>
            <Picker id="ew-prof" label="Profil CW/UW" value={s.profile} options={PROFILE_OPTIONS} onChange={(v) => set({ profile: v })} />
          </div>
        )}
        {s.frame !== 'glued' && (
          <div className="field">
            <label htmlFor="ew-sp">{s.frame === 'point-fix' ? 'Rozstaw łączników poziomo' : 'Rozstaw profili'}</label>
            <Picker id="ew-sp" label="Rozstaw" value={s.studSpacing} options={SPACING_OPTIONS} onChange={(v) => set({ studSpacing: v })} />
          </div>
        )}
        <div className="field">
          <label htmlFor="ew-sides">Płyty</label>
          <Picker
            id="ew-sides"
            label="Płyty"
            value={s.sides}
            options={[
              { value: 2, label: 'obustronnie', short: 'obie strony' },
              { value: 1, label: 'jednostronnie', short: 'jedna' },
            ]}
            onChange={(v) => set({ sides: v })}
          />
        </div>
      </div>
      <div className="grid-3">
        <NumField id="ew-layers" label="Warstwy płyt na stronę" unit="szt." value={s.layers} min={1} max={3} onChange={(v) => set({ layers: Math.round(v) })} />
        <NumField
          id="ew-maxh"
          label="Maks. wysokość (0 = brak)"
          unit="cm"
          value={maxH}
          min={0}
          max={1200}
          onChange={(v) => set({ maxHeight: v > 0 ? { [s.studSpacing]: v } : undefined })}
        />
        {(s.frame === 'cd-lining' || s.frame === 'hat-lining') && (
          <NumField
            id="ew-br"
            label={s.frame === 'hat-lining' ? 'Rozstaw kołków w rzędzie' : 'Rozstaw uchwytów ES'}
            unit="cm"
            value={s.bracketSpacing ?? 100}
            min={30}
            max={150}
            onChange={(v) => set({ bracketSpacing: v })}
          />
        )}
        {s.frame === 'point-fix' && (
          <NumField id="ew-pt" label="Rozstaw łączników pionowo" unit="cm" value={s.pointSpacing ?? 50} min={30} max={60} onChange={(v) => set({ pointSpacing: v })} />
        )}
        {s.frame === 'separate' && (
          <NumField id="ew-gap" label="Odstęp między rusztami" unit="cm" value={s.gap ?? 10} min={0} max={60} onChange={(v) => set({ gap: v })} />
        )}
      </div>
      <BoardSelect id="ew-board" value={s.defaultBoard} onChange={(v) => set({ defaultBoard: v })} />
      <label className="check">
        <input type="checkbox" checked={s.insulationDefault} onChange={(e) => set({ insulationDefault: e.target.checked })} />
        Domyślnie z wełną mineralną
      </label>
      <div className="field">
        <label htmlFor="ew-info">Opis</label>
        <input id="ew-info" value={s.info} onChange={(e) => set({ info: e.target.value })} />
      </div>
      <Preview lines={preview} />
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Anuluj
        </button>
        <button type="submit" className="btn primary">
          Zapisz system
        </button>
      </div>
    </form>
  );
}

function CeilingEditor({ initial, onSave, onCancel }: { initial: CeilingSystem; onSave: (s: CeilingSystem) => void; onCancel: () => void }) {
  const [s, setS] = useState(initial);
  const set = (p: Partial<CeilingSystem>) => setS((x) => ({ ...x, ...p }));
  const preview = useMemo(() => ceilingConsumption(s), [s]);
  const hung = isHungCeiling(s.kind);
  return (
    <form
      className="card editor"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...s, info: s.info || 'System własny' });
      }}
    >
      <div className="field">
        <label htmlFor="ec-name">Nazwa</label>
        <input id="ec-name" value={s.name} onChange={(e) => set({ name: e.target.value })} required />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="ec-kind">Rodzaj</label>
          <Picker
            id="ec-kind"
            label="Rodzaj"
            value={s.kind}
            mode="sheet"
            options={(Object.keys(CEILING_KIND_LABEL) as CeilingKind[]).map((k) => ({ value: k, label: CEILING_KIND_LABEL[k] }))}
            onChange={(kind) =>
              set({ kind, profile: kind === 'cw-span' ? (s.profile ?? 75) : s.profile, hangerType: kind === 'direct' ? 'es' : 'noniusz' })
            }
          />
        </div>
        <NumField id="ec-layers" label="Warstwy płyt" unit="szt." value={s.layers} min={1} max={3} onChange={(v) => set({ layers: Math.round(v) })} />
      </div>
      <div className="grid-3">
        {(s.kind === 'two-level' || s.kind === 'one-level' || s.kind === 'ua-span' || s.kind === 'point-fix') && (
          <NumField id="ec-main" label={s.kind === 'ua-span' ? 'Rozstaw UA 50' : s.kind === 'point-fix' ? 'Siatka łączników – kierunek 1' : 'Rozstaw nośnych'} unit="cm" value={s.mainSpacing} min={40} max={150} onChange={(v) => set({ mainSpacing: v })} />
        )}
        <NumField
          id="ec-sec"
          label={s.kind === 'cw-span' ? 'Rozstaw CW' : s.kind === 'direct' || s.kind === 'parallel' ? 'Rozstaw CD' : s.kind === 'point-fix' ? 'Siatka łączników – kierunek 2' : 'Rozstaw montażowych'}
          unit="cm"
          value={s.secondarySpacing}
          min={20}
          max={60}
          onChange={(v) => set({ secondarySpacing: v })}
        />
        {hung && (
          <NumField id="ec-hang" label="Rozstaw wieszaków" unit="cm" value={s.hangerSpacing} min={30} max={150} onChange={(v) => set({ hangerSpacing: v })} />
        )}
        {s.kind === 'cw-span' && (
          <div className="field">
            <label htmlFor="ec-prof">Profil CW/UW</label>
            <Picker id="ec-prof" label="Profil CW/UW" value={s.profile ?? 75} options={PROFILE_OPTIONS} onChange={(v) => set({ profile: v })} />
          </div>
        )}
        {s.kind === 'direct' && (
          <div className="field">
            <label htmlFor="ec-ht">Mocowanie</label>
            <Picker
              id="ec-ht"
              label="Mocowanie"
              value={s.hangerType ?? 'es'}
              options={[
                { value: 'es' as HangerType, label: 'uchwyty ES', short: 'ES' },
                { value: 'elastic' as HangerType, label: 'uchwyty elastyczne', short: 'elastyczne' },
                { value: 'attic' as HangerType, label: 'wieszaki do poddaszy', short: 'do poddaszy' },
                { value: 'hat' as HangerType, label: 'profile kapeluszowe na dyblach (bez uchwytów)', short: 'kapeluszowe' },
              ]}
              onChange={(v) => set({ hangerType: v })}
            />
          </div>
        )}
      </div>
      {s.kind !== 'point-fix' && <div className="grid-2">
        <NumField id="ec-so" label="Wkręty – warstwa zewn." unit="szt./m²" value={s.screwsOuter} min={5} max={40} step={0.5} onChange={(v) => set({ screwsOuter: v })} />
        <NumField id="ec-si" label="Wkręty – warstwy wewn." unit="szt./m²" value={s.screwsInner} min={0} max={30} step={0.5} onChange={(v) => set({ screwsInner: v })} />
      </div>}
      <BoardSelect id="ec-board" value={s.defaultBoard} onChange={(v) => set({ defaultBoard: v })} />
      <div className="field">
        <label htmlFor="ec-info">Opis</label>
        <input id="ec-info" value={s.info} onChange={(e) => set({ info: e.target.value })} />
      </div>
      <Preview lines={preview} />
      <div className="actions">
        <button type="button" className="btn ghost" onClick={onCancel}>
          Anuluj
        </button>
        <button type="submit" className="btn primary">
          Zapisz system
        </button>
      </div>
    </form>
  );
}

function Preview({ lines }: { lines: ConsumptionLine[] }) {
  return (
    <table className="consumption">
      <caption>Podgląd zużycia na 1 m²</caption>
      <tbody>
        {lines.map((l) => (
          <tr key={l.key}>
            <td>{l.name}</td>
            <td>
              {fmtNum(l.qty)} {l.unit}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
