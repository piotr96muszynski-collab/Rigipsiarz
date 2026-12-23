import { useId, useState, type ReactNode } from 'react';
import type { BoardLengthPref } from '../calc/boardLength';
import type { AppProfileLengths } from '../calc/profileLength';
import { maxCeilingHeight } from '../calc/ceilingLevels';
import { MAKER_PREFS } from '../calc/quickChoice';
import { ceilingSystemById } from '../catalog/rigips';
import type { Project } from '../model/types';
import { BUILD_INFO, versionLabel } from '../app/version';
import { AppVersion } from './AppVersion';
import { BoardLengthField } from './BoardLengthField';
import { DimInput } from './DimInput';
import { Icon } from './Icon';
import { ProfileLengthsField } from './ProfileLengthsField';
import { ThemeField } from './ThemeField';
import { WoolSettings } from './WoolField';
import { useMakerPref } from './prefs';
import { LENGTH_HINT, boardLengthValue, metersValue, profileLengthsValue, wasteValue, woolValue } from './settingsSummary';
import { THEME_OPTIONS, themePref, type ThemePref } from './theme';
import './settings.css';

/**
 * Ustawienia jako lista wartości (jak w ustawieniach telefonu): wiersz = nazwa + obecna wartość.
 * Dotknięcie wiersza rozwija pod nim wybór; naraz otwarty jest jeden wiersz.
 */

type Open = { open: string | null; setOpen: (k: string | null) => void };

export function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="set-group">
      <h2>{title}</h2>
      <div className="set-list">{children}</div>
    </section>
  );
}

/** Wiersz rozwijany: wartość po prawej, wybór pod spodem */
function Row({ id, label, value, ctx, children }: { id: string; label: string; value?: string; ctx: Open; children: ReactNode }) {
  const bodyId = useId();
  const on = ctx.open === id;
  return (
    <div className={`set-item ${on ? 'open' : ''}`}>
      <button type="button" className="set-row" aria-expanded={on} aria-controls={bodyId} onClick={() => ctx.setOpen(on ? null : id)}>
        <span className="set-label">{label}</span>
        {value && <span className="set-value">{value}</span>}
        <Icon name="chevR" size={20} />
      </button>
      {on && (
        <div className="set-body" id={bodyId}>
          {children}
        </div>
      )}
    </div>
  );
}

/** Wiersz, który coś otwiera albo robi (katalog, dalmierz, zapis do pliku) */
function ActionRow({ label, value, onClick, href }: { label: string; value?: string; onClick?: () => void; href?: string }) {
  const inner = (
    <>
      <span className="set-label">{label}</span>
      {value && <span className="set-value">{value}</span>}
      <Icon name="chevR" size={20} />
    </>
  );
  return (
    <div className="set-item">
      {href ? (
        <a className="set-row" href={href}>
          {inner}
        </a>
      ) : (
        <button type="button" className="set-row" onClick={onClick}>
          {inner}
        </button>
      )}
    </div>
  );
}

export function useOpenRow(): Open {
  const [open, setOpen] = useState<string | null>(null);
  return { open, setOpen };
}

const WASTE_PICKS = [0, 5, 10, 15];

/** „Ten projekt”: zapas, wysokości, długość płyt, wełna, zapis do pliku */
export function ProjectSettingsGroup({
  project,
  update,
  appBoardLen,
  onSaveFile,
  ctx,
}: {
  project: Project;
  update: (fn: (d: Project) => void) => void;
  appBoardLen: BoardLengthPref;
  onSaveFile: () => void;
  ctx: Open;
}) {
  const st = project.settings;
  const sys = ceilingSystemById(st.defaultCeilingSystem);
  const top = maxCeilingHeight(st.defaultHeight, sys, sys.defaultBoard);
  const ceilingH = Math.min(st.ceilingHeight ?? top, top);
  const wasteOn = st.wasteEnabled ? st.waste : 0;
  const setWaste = (v: number) =>
    update((d) => {
      const w = Math.max(0, Math.min(50, Math.round(v) || 0));
      d.settings.wasteEnabled = w > 0;
      if (w > 0) d.settings.waste = w;
    });
  return (
    <SettingsGroup title="Ten projekt">
      <Row id="waste" label="Zapas na docinki" value={wasteValue(st.wasteEnabled, st.waste)} ctx={ctx}>
        <div className="seg" role="radiogroup" aria-label="Zapas na docinki">
          {WASTE_PICKS.map((w) => (
            <button type="button" key={w} role="radio" aria-checked={wasteOn === w} className={wasteOn === w ? 'on' : ''} onClick={() => setWaste(w)}>
              {w ? `${w}%` : 'Bez zapasu'}
            </button>
          ))}
        </div>
        <div className="field narrow">
          <label htmlFor="waste-other">Inny zapas</label>
          <div className="input-unit">
            <input id="waste-other" type="number" inputMode="numeric" min={0} max={50} value={wasteOn} onChange={(e) => setWaste(Number(e.target.value))} />
            <span className="unit">%</span>
          </div>
        </div>
        <small className="hint">Dolicza się do płyt, wkrętów, taśm, masy i wełny. Profile są liczone z rozkroju.</small>
      </Row>
      <Row id="height" label="Wysokość do stropu" value={metersValue(st.defaultHeight)} ctx={ctx}>
        <DimInput label="Wysokość do stropu" unit="m" value={st.defaultHeight} min={100} max={1000} onChange={(v) => update((d) => void (d.settings.defaultHeight = v))} />
        <small className="hint">Nowe ściany dochodzą do stropu. Narysowane już ściany zmienisz na planie.</small>
      </Row>
      <Row id="ceiling" label="Sufit podwieszany na wysokości" value={metersValue(ceilingH)} ctx={ctx}>
        <DimInput label="Sufit podwieszany na wysokości" unit="m" value={ceilingH} min={50} max={top} onChange={(v) => update((d) => void (d.settings.ceilingHeight = v))} />
        <small className="hint">Dotyczy nowych sufitów. Najwyżej {metersValue(top)} – tyle zostaje pod stropem na wieszaki i profile.</small>
      </Row>
      <Row id="board" label="Długość płyt" value={boardLengthValue(st.boardLength, appBoardLen)} ctx={ctx}>
        <BoardLengthField
          label="Długość płyt w tym projekcie"
          value={st.boardLength}
          inherit={appBoardLen}
          hint={LENGTH_HINT}
          onChange={(v) =>
            update((d) => {
              if (v === undefined) delete d.settings.boardLength;
              else d.settings.boardLength = v;
            })
          }
        />
      </Row>
      <Row id="wool" label="Wełna" value={woolValue(st.wool)} ctx={ctx}>
        <WoolSettings
          wool={st.wool}
          onChange={(t, choice) =>
            update((d) => {
              const next = { ...(d.settings.wool ?? {}) };
              if (choice) next[String(t)] = choice;
              else delete next[String(t)];
              d.settings.wool = next;
            })
          }
        />
      </Row>
      <ActionRow label="Zapisz do pliku albo wyślij" onClick={onSaveFile} />
    </SettingsGroup>
  );
}

/** „Cała aplikacja”: producent, długości, wygląd, dalmierz, katalog, wersja */
export function AppSettingsGroup({
  appBoardLen,
  setAppBoardLen,
  appProfileLen,
  setAppProfileLen,
  onOpenCatalog,
  ctx,
  title = 'Cała aplikacja',
}: {
  appBoardLen: BoardLengthPref;
  setAppBoardLen: (v: BoardLengthPref) => void;
  appProfileLen: AppProfileLengths;
  setAppProfileLen: (v: AppProfileLengths) => void;
  onOpenCatalog: () => void;
  ctx: Open;
  title?: string;
}) {
  const [maker, saveMaker] = useMakerPref();
  const [theme, setTheme] = useState<ThemePref>(themePref);
  return (
    <SettingsGroup title={title}>
      <Row id="maker" label="Materiały producenta" value={MAKER_PREFS.find((m) => m.id === maker)?.label ?? 'Nie wybrano'} ctx={ctx}>
        <div className="seg" role="radiogroup" aria-label="Producent materiałów">
          {MAKER_PREFS.map((m) => (
            <button type="button" key={m.id} role="radio" aria-checked={maker === m.id} className={maker === m.id ? 'on' : ''} onClick={() => saveMaker(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        <small className="hint">Nowe wyliczenie podpowiada systemy tego producenta. „Nie wiem” – Rigips.</small>
      </Row>
      <Row id="app-board" label="Długość płyt" value={boardLengthValue(appBoardLen)} ctx={ctx}>
        <BoardLengthField label="Długość płyt – domyślnie" value={appBoardLen} onChange={(v) => setAppBoardLen(v ?? 'auto')} hint={LENGTH_HINT} />
      </Row>
      <Row id="app-profile" label="Długość profili" value={profileLengthsValue(appProfileLen)} ctx={ctx}>
        <ProfileLengthsField label="Długość profili – domyślnie" value={appProfileLen} onChange={setAppProfileLen} />
      </Row>
      <Row id="theme" label="Wygląd" value={THEME_OPTIONS.find((o) => o.value === theme)?.label} ctx={ctx}>
        <ThemeField bare onChange={setTheme} />
      </Row>
      <ActionRow label="Dalmierz Bluetooth" value="Sprawdź" href="#dalmierz" />
      <ActionRow label="Katalog systemów" onClick={onOpenCatalog} />
      <Row id="version" label="Wersja aplikacji" value={versionLabel(BUILD_INFO)} ctx={ctx}>
        <AppVersion />
      </Row>
    </SettingsGroup>
  );
}

export function DeleteProjectButton({ onDelete }: { onDelete: () => void }) {
  return (
    <button type="button" className="set-delete" onClick={onDelete}>
      <Icon name="trash" />
      <span>Usuń projekt</span>
    </button>
  );
}
