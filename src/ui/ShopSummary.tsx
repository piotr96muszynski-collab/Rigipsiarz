import { unitLabel, type ProjectCalc } from '../calc/materials';
import { itemTitle } from '../calc/shopping';
import type { Project } from '../model/types';

const fmtQty = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','));

/** Ile pozycji pokazać w skrócie – płyty i profile są na początku listy */
export const SUMMARY_ROWS = 5;

/**
 * Komputer: skrót zakupów całego projektu pod panelem ściany (makieta „Plan na komputerze”).
 * Liczby zmieniają się od razu, gdy zmieniasz ścianę – bez przechodzenia do Zakupów.
 */
export function ShopSummary({ project, calc, onOpen }: { project: Project; calc: ProjectCalc; onOpen: () => void }) {
  const lines = calc.total;
  if (!lines.length) return null;
  const bought = project.bought ?? {};
  const done = lines.filter((l) => bought[l.key]).length;
  return (
    <section className="shop-sum" aria-label="Zakupy do całego projektu">
      <header>
        <h2>Zakupy do całego projektu</h2>
        <button type="button" className="link-btn" onClick={onOpen}>
          {lines.length} poz.{done > 0 ? `, kupione ${done}` : ''}
        </button>
      </header>
      <ul>
        {lines.slice(0, SUMMARY_ROWS).map((l) => {
          const { title, length } = itemTitle(l);
          const qty = l.packs ?? l.qty;
          const unit = l.packs ? (l.packUnit ?? l.unit) : l.unit;
          return (
            <li key={l.key} className={bought[l.key] ? 'done' : ''}>
              <span className="shop-sum-name">
                <strong>{title}</strong>
                {length && <span>długość {length}</span>}
              </span>
              <strong className="shop-sum-qty">{fmtQty(qty)}</strong>
              <span className="shop-sum-unit">{unitLabel(qty, unit)}</span>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn primary shop-sum-all" onClick={onOpen}>
        {lines.length > SUMMARY_ROWS ? `Cała lista zakupów (jeszcze ${lines.length - SUMMARY_ROWS})` : 'Cała lista zakupów'}
      </button>
    </section>
  );
}
