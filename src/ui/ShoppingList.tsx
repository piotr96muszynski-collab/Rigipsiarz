import { useMemo, useState } from 'react';
import { materialsToCsv, unitLabel, type MaterialLine, type ProjectCalc } from '../calc/materials';
import { NOT_COUNTED, emptyListHint, itemSubline, itemTitle, projectWarnings, shareHeader } from '../calc/shopping';
import { cornerTypeById, resolveFinishing } from '../catalog/finishing';
import { formatPLN, priceLines, storeSearchUrl, type PriceBook, type PricedLine } from '../model/prices';
import type { Project } from '../model/types';
import { appProfileLength, profileLengthLabel, type ProfileLengthPref } from '../calc/profileLength';
import { baseBoardLength, type BoardSheetPref } from '../calc/boardLength';
import './shopping.css';

interface Props {
  project: Project;
  calc: ProjectCalc;
  lines: MaterialLine[];
  prices: PriceBook;
  setPrice: (key: string, value: number | undefined) => void;
  update: (fn: (d: Project) => void) => void;
  /** Otwiera wykończenie (masa, narożniki, taśmy) */
  onOpenFinishing: () => void;
  /** Otwiera plan (tam są ściany, sufity i szczegóły uwag) */
  onOpenElements: () => void;
}

/** Wybór długości handlowej profilu – zapis w projekcie, ilości przeliczają się z rozkroju */
function ProfileLengthSelect({ pid, pref, choices, update }: { pid: string; pref: ProfileLengthPref; choices: number[]; update: Props['update'] }) {
  const app = appProfileLength(pid);
  return (
    <label className="item-len">
      <span>Kupuję po</span>
      <select
        value={String(pref)}
        onChange={(e) => {
          const v: ProfileLengthPref = e.target.value === 'auto' ? 'auto' : Number(e.target.value);
          update((d) => {
            const next = { ...(d.settings.profileLengths ?? {}) };
            // jak w aplikacji = bez nadpisania w projekcie
            if (v === app) delete next[pid];
            else next[pid] = v;
            if (Object.keys(next).length) d.settings.profileLengths = next;
            else delete d.settings.profileLengths;
          });
        }}
        aria-label={`Długość profili: ${pid}`}
      >
        <option value="auto">Auto (z rozkroju)</option>
        {choices.map((c) => (
          <option key={c} value={String(c)}>
            {profileLengthLabel(c)}
          </option>
        ))}
      </select>
    </label>
  );
}

const fmtSheet = (cm: number) => `${(cm / 100).toFixed(cm % 10 ? 2 : 1).replace('.', ',')} m`;

/** Wybór długości arkusza płyty – zapis w projekcie, rozkład płyt i ilości przeliczają się z projektu */
function BoardLengthSelect({ bid, pref, choices, update }: { bid: string; pref: BoardSheetPref; choices: number[]; update: Props['update'] }) {
  const base = baseBoardLength();
  return (
    <label className="item-len">
      <span>Kupuję po</span>
      <select
        value={String(pref)}
        onChange={(e) => {
          const v: BoardSheetPref = e.target.value === 'auto' ? 'auto' : Number(e.target.value);
          update((d) => {
            const next = { ...(d.settings.boardLengths ?? {}) };
            // jak w ustawieniach projektu = bez osobnego wyboru dla tej płyty
            if (v === base) delete next[bid];
            else next[bid] = v;
            if (Object.keys(next).length) d.settings.boardLengths = next;
            else delete d.settings.boardLengths;
          });
        }}
        aria-label={`Długość płyt: ${bid}`}
      >
        <option value="auto">Auto (do wysokości)</option>
        {choices.map((c) => (
          <option key={c} value={String(c)}>
            {fmtSheet(c)}
          </option>
        ))}
      </select>
    </label>
  );
}

const fmtQty = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','));

function PriceField({ l, setPrice }: { l: PricedLine; setPrice: Props['setPrice'] }) {
  return (
    <span className="item-price">
      <input
        inputMode="decimal"
        placeholder="cena"
        defaultValue={l.price !== undefined ? String(l.price).replace('.', ',') : ''}
        onBlur={(e) => {
          const v = parseFloat(e.target.value.replace(',', '.'));
          setPrice(l.key, Number.isFinite(v) ? v : undefined);
        }}
        aria-label={`Cena za ${l.buyUnit}: ${l.name}`}
      />
      <span className="muted">zł/{l.buyUnit}</span>
      {l.total !== undefined && <strong>{formatPLN(l.total)}</strong>}
    </span>
  );
}

/** Jeden wiersz: duże pole do odhaczenia, nazwa, po co, ilość dużymi cyframi; szczegóły po dotknięciu strzałki */
function ShopRow({
  l,
  done,
  showPrices,
  toggle,
  setPrice,
  update,
}: {
  l: PricedLine;
  done: boolean;
  showPrices: boolean;
  toggle: (v: boolean) => void;
  setPrice: Props['setPrice'];
  update: Props['update'];
}) {
  const [open, setOpen] = useState(false);
  const { title, length } = itemTitle(l);
  const sub = itemSubline(l);
  const hasDetails = !!(l.note || l.board?.first || l.profile?.first) || !showPrices;
  const detailsId = `det-${l.key}`;
  return (
    <li className={`shop-row ${done ? 'done' : ''}`}>
      <div className="shop-line">
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          className="shop-hit"
          onClick={() => toggle(!done)}
          aria-label={`Kupione: ${l.name}`}
        >
          <span className="shop-box" aria-hidden>
            {done && (
              <svg viewBox="0 0 24 24">
                <path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </span>
          <span className="shop-text">
            <span className="shop-name">
              {title}
              {length && <span className="shop-len">{length}</span>}
            </span>
            {sub && <span className="shop-sub">{sub}</span>}
          </span>
          <span className="shop-qty">
            <strong>{fmtQty(l.buyQty)}</strong>
            <span>{unitLabel(l.buyQty, l.buyUnit)}</span>
          </span>
        </button>
        {hasDetails && (
          <button
            type="button"
            className={`shop-more ${open ? 'on' : ''}`}
            aria-expanded={open}
            aria-controls={detailsId}
            aria-label={`Szczegóły: ${l.name}`}
            onClick={() => setOpen(!open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
      {showPrices && (
        <div className="shop-price-line">
          <PriceField l={l} setPrice={setPrice} />
        </div>
      )}
      {open && (
        <div className="shop-details" id={detailsId}>
          {l.note && <p>{l.note}</p>}
          {l.board?.first && <BoardLengthSelect {...l.board} update={update} />}
          {l.profile?.first && <ProfileLengthSelect {...l.profile} update={update} />}
          {!showPrices && <PriceField l={l} setPrice={setPrice} />}
          <a href={storeSearchUrl(l.name)} target="_blank" rel="noreferrer" className="link">
            Szukaj w sklepie Bricoman
          </a>
        </div>
      )}
    </li>
  );
}

export function ShoppingList({ project, calc, lines, prices, setPrice, update, onOpenFinishing, onOpenElements }: Props) {
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  const [showPrices, setShowPrices] = useState(false);
  const priced = useMemo(() => priceLines(lines, prices), [lines, prices]);
  const groups = useMemo(() => {
    const m = new Map<string, typeof priced>();
    for (const l of priced) m.set(l.group, [...(m.get(l.group) ?? []), l]);
    return [...m.entries()];
  }, [priced]);
  const warnings = useMemo(() => projectWarnings(project, calc), [project, calc]);
  const bought = project.bought ?? {};
  const doneCount = priced.filter((l) => bought[l.key]).length;
  const total = priced.reduce((s, l) => s + (l.total ?? 0), 0);
  const pricedCount = priced.filter((l) => l.price !== undefined).length;
  const missingPrices = priced.length - pricedCount;
  const { waste, wasteEnabled } = project.settings;

  const fin = resolveFinishing(project.settings.finishing);
  const compound = lines.find((l) => l.group === 'Wykończenie' && /^(MASA|ATLAS_STONER)/.test(l.pid ?? ''));
  const finSummary = [compound ? itemTitle(compound).title : undefined, `narożniki: ${(cornerTypeById(fin.external)?.name ?? '').toLowerCase()}`]
    .filter(Boolean)
    .join(' · ');

  const asText = () =>
    [
      `${project.name} – lista zakupów`,
      ...shareHeader(project),
      ...groups.flatMap(([g, ls]) => [
        '',
        g.toUpperCase(),
        ...ls.map((l) => `${bought[l.key] ? '✓' : '☐'} ${l.name}: ${fmtQty(l.buyQty)} ${unitLabel(l.buyQty, l.buyUnit)}${l.packs ? ` (${fmtQty(l.qty)} ${l.unit})` : ''}`),
      ]),
      ...(pricedCount ? ['', `Razem: ${formatPLN(total)}${missingPrices ? ` (bez ${missingPrices} poz. bez ceny)` : ''}`] : []),
    ].join('\n');

  const download = () => {
    const blob = new Blob(['﻿' + materialsToCsv(lines)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${project.name.replace(/[^\p{L}\p{N}]+/gu, '-')}-materialy.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const share = async () => {
    const text = asText();
    if (navigator.share) {
      try {
        await navigator.share({ title: project.name, text });
        return;
      } catch {
        /* anulowano */
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareMsg('Skopiowano listę do schowka');
    } catch {
      setShareMsg('Nie udało się skopiować listy');
    }
    setTimeout(() => setShareMsg(null), 3000);
  };

  if (!lines.length)
    return (
      <div className="empty">
        <h3>Lista jest pusta</h3>
        <p>{emptyListHint(project)}</p>
        <button type="button" className="btn" onClick={onOpenElements}>
          Przejdź do planu
        </button>
        {warnings.length > 0 && <WarningsBar warnings={warnings} onOpen={onOpenElements} />}
      </div>
    );

  return (
    <div className="shopping shop2">
      <div className="shop-head">
        <div className="shop-progress">
          <span className="shop-progress-label">
            Kupione {doneCount} z {priced.length}
          </span>
          <div className="progress-line" aria-hidden>
            <div style={{ width: `${(doneCount / priced.length) * 100}%` }} />
          </div>
        </div>
        <button
          type="button"
          className={`btn shop-waste ${wasteEnabled ? 'on' : ''}`}
          aria-pressed={wasteEnabled}
          onClick={() => update((d) => void (d.settings.wasteEnabled = !d.settings.wasteEnabled))}
          title="Zapas na docinki i pomyłki (płyty, wkręty, taśmy, masa, wełna)"
        >
          {wasteEnabled ? `Zapas ${waste}%` : 'Bez zapasu'}
        </button>
      </div>
      <p className="shop-waste-note muted small">
        {wasteEnabled ? `Doliczony zapas ${waste}% na docinki i pomyłki. Profile liczone z rozkroju.` : 'Ilości bez zapasu na docinki i pomyłki.'}
      </p>

      {warnings.length > 0 && <WarningsBar warnings={warnings} onOpen={onOpenElements} />}

      <div className="shop-total">
        {pricedCount > 0 ? (
          <>
            <span>
              Koszt{missingPrices ? <small> bez {missingPrices} poz. bez ceny</small> : null}
            </span>
            <strong>{formatPLN(total)}</strong>
          </>
        ) : (
          <span className="muted">Ile to kosztuje? Wpisz ceny, a suma pojawi się tutaj.</span>
        )}
        <button type="button" className="btn small" aria-pressed={showPrices} onClick={() => setShowPrices(!showPrices)}>
          {showPrices ? 'Ukryj ceny' : 'Wpisz ceny'}
        </button>
      </div>

      <div className="groups">
        {groups.map(([g, ls]) => (
          <section key={g} className="group shop-group">
            <h3>{g}</h3>
            {g === 'Wykończenie' && (
              <button type="button" className="shop-fin" onClick={onOpenFinishing}>
                <span>
                  <strong>Masa i narożniki</strong>
                  <span className="shop-sub">{finSummary}</span>
                </span>
                <span className="link">Zmień</span>
              </button>
            )}
            <ul>
              {ls.map((l) => (
                <ShopRow
                  key={l.key}
                  l={l}
                  done={!!bought[l.key]}
                  showPrices={showPrices}
                  toggle={(v) => update((d) => void ((d.bought ??= {})[l.key] = v))}
                  setPrice={setPrice}
                  update={update}
                />
              ))}
            </ul>
          </section>
        ))}
        {!groups.some(([g]) => g === 'Wykończenie') && (
          <button type="button" className="shop-fin" onClick={onOpenFinishing}>
            <span>
              <strong>Wykończenie: masa i narożniki</strong>
              <span className="shop-sub">{finSummary}</span>
            </span>
            <span className="link">Zmień</span>
          </button>
        )}
      </div>

      <details className="shop-missing">
        <summary>Czego tu nie ma – kup osobno</summary>
        {NOT_COUNTED.map((g) => (
          <div key={g.title}>
            <strong>{g.title}</strong>
            <ul>
              {g.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
        ))}
      </details>

      <div className="actions wrap no-print shop-actions">
        <button className="btn primary" onClick={share}>
          Wyślij listę
        </button>
        <button className="btn" onClick={() => window.print()}>
          Drukuj / PDF
        </button>
        <button className="btn" onClick={download}>
          Pobierz CSV
        </button>
        {shareMsg && (
          <span className="muted small share-msg" role="status">
            {shareMsg}
          </span>
        )}
      </div>
      <p className="muted small disclaimer">
        Ilości wg typowych wytycznych montażu systemów Rigips, Knauf, Norgips, Siniat i ATLAS. Długość płyt i profili zmienisz w szczegółach pozycji
        („Kupuję po”). Przed zamówieniem sprawdź kartę techniczną systemu.
      </p>
    </div>
  );
}

function WarningsBar({ warnings, onOpen }: { warnings: { where: string; text: string }[]; onOpen: () => void }) {
  const n = warnings.length;
  return (
    <details className="shop-warn" open={n <= 2}>
      <summary>
        <span className="shop-warn-ico" aria-hidden>
          !
        </span>
        {n === 1 ? '1 uwaga do projektu' : `${n} ${n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 'uwagi' : 'uwag'} do projektu`}
      </summary>
      <ul>
        {warnings.map((w) => (
          <li key={`${w.where}|${w.text}`}>
            <strong>{w.where}:</strong> {w.text}
          </li>
        ))}
      </ul>
      <button type="button" className="btn small" onClick={onOpen}>
        Pokaż na planie
      </button>
    </details>
  );
}
