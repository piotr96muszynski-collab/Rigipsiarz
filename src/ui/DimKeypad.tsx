import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { connectLaser } from '../device/laser';
import { useBack } from './back';
import { type DimUnit, type FieldUnit, formatDim, guessUnit, parseDim, pressKey } from './dimParse';
import { BurstDetector, parseMeterText } from './keyboardMeter';
import { isActiveMeasureTarget, setActiveMeasureTarget } from './measure';
import { useLaser } from './useLaser';

interface Props {
  label: string;
  /** wartość w cm */
  value: number;
  unit: FieldUnit;
  min: number;
  max: number;
  /** zatwierdzona wartość w cm */
  onCommit: (cm: number) => void;
  onClose: () => void;
  /** etykieta następnego pola wymiaru w tej samej grupie (przycisk „Dalej”) */
  nextLabel?: string;
  onNext?: () => void;
  /** rysunek nad wartością (co to za wymiar) */
  picture?: ReactNode;
}

const UNITS: DimUnit[] = ['m', 'cm', 'mm'];
/** Powyżej tej wartości ostrzegamy „Na pewno?” – ściany i sufity z płyt rzadko mają ponad 30 m */
const SUSPICIOUS_CM = 3000;
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', 'back'];

/**
 * Duża klawiatura wymiaru na telefonie (arkusz od dołu): wartość jak na miarce, jednostka do wyboru,
 * pomiar z dalmierza Bluetooth lub dalmierza-klawiatury trafia prosto tutaj.
 */
export function DimKeypad({ label, value, unit, min, max, onCommit, onClose, nextLabel, onNext, picture }: Props) {
  const [text, setText] = useState(() => formatDim(value, unit));
  // fresh = na ekranie stara wartość; pierwsza cyfra ją zastępuje
  const [fresh, setFresh] = useState(true);
  // jednostka wybrana ręcznie; bez niej zgadujemy z wpisu
  const [forced, setForced] = useState<DimUnit | null>(null);
  const [shake, setShake] = useState(0);
  const laser = useLaser();
  const burst = useRef(new BurstDetector());
  const burstTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const textRef = useRef(text);
  textRef.current = text;

  const shownUnit: DimUnit = forced ?? (fresh ? unit : guessUnit(text, unit, min, max));
  const parsed = text ? parseDim(text, unit, min, max, shownUnit) : null;
  const tooSmall = parsed && parsed.cm < min;
  const tooBig = parsed && parsed.cm > max;
  const valid = parsed && !tooSmall && !tooBig;
  const suspicious = !!valid && !fresh && parsed.cm > SUSPICIOUS_CM;

  const close = () => {
    clearTimeout(burstTimer.current);
    onClose();
  };
  useBack(true, close);

  /** Wartość z dalmierza: pokazujemy ją w jednostce pola i od razu zapisujemy */
  const takeMeasure = (cm: number) => {
    setText(formatDim(cm, unit));
    setForced(null);
    setFresh(true);
    navigator.vibrate?.(30);
    if (cm >= min && cm <= max) onCommit(cm);
  };
  const takeRef = useRef(takeMeasure);
  takeRef.current = takeMeasure;

  // pomiary z dalmierza Bluetooth trafiają do otwartej klawiatury
  useEffect(() => {
    const l = (cm: number) => takeRef.current(cm);
    setActiveMeasureTarget(l);
    return () => {
      if (isActiveMeasureTarget(l)) setActiveMeasureTarget(null);
      clearTimeout(burstTimer.current);
    };
  }, []);

  const press = (key: string) => {
    const t = pressKey(text, key, fresh, shownUnit);
    setText(t);
    setFresh(false);
  };

  const pickUnit = (u: DimUnit) => {
    // stara wartość: ta sama długość w innej jednostce; wpisana liczba: czytamy ją w nowej jednostce
    if (fresh && parsed) setText(formatDim(parsed.cm, u));
    setForced(u);
  };

  const done = (then?: () => void) => {
    if (fresh || text === '') return then ? then() : close();
    if (!valid) {
      setShake((s) => s + 1);
      navigator.vibrate?.([40, 60, 40]);
      return;
    }
    onCommit(parsed.cm);
    if (then) then();
    else close();
  };
  const doneRef = useRef(done);
  doneRef.current = done;
  const pressRef = useRef(press);
  pressRef.current = press;

  // klawiatura fizyczna i dalmierz udający klawiaturę (szybka seria znaków, zob. keyboardMeter.ts)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') return void (e.preventDefault(), close());
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        return void (burst.current.isBurst(textRef.current) ? finishBurst() : doneRef.current());
      }
      if (e.key === 'Backspace') return void (e.preventDefault(), pressRef.current('back'));
      if (e.key.length !== 1) return;
      e.preventDefault();
      burst.current.key(e.timeStamp || performance.now());
      if (/^[\d.,]$/.test(e.key)) pressRef.current(e.key === '.' ? ',' : e.key);
      clearTimeout(burstTimer.current);
      burstTimer.current = setTimeout(() => burst.current.isBurst(textRef.current) && finishBurst(), 300);
    };
    const finishBurst = () => {
      clearTimeout(burstTimer.current);
      const cm = parseMeterText(textRef.current.replace(',', '.'));
      burst.current.reset();
      if (cm !== null) takeRef.current(cm);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const laserOn = laser.status === 'connected';
  const laserBusy = laser.status === 'connecting' || laser.status === 'reconnecting';

  const blocked = !fresh && text !== '' && !valid;
  let note: { text: string; error?: boolean; warn?: boolean } | null = null;
  if (tooSmall) note = { text: `Za mało – najmniej ${formatDim(min, unit)} ${unit}`, error: true };
  else if (tooBig) note = { text: `Za dużo – najwięcej ${formatDim(max, unit)} ${unit}`, error: true };
  else if (suspicious) note = { text: `Na pewno ${formatDim(parsed.cm, 'm')} m? Sprawdź, czy to nie centymetry`, warn: true };
  else if (parsed && !fresh && shownUnit !== unit) note = { text: `${text} ${shownUnit} = ${formatDim(parsed.cm, unit)} ${unit}` };
  else if (parsed && !fresh && unit === 'm' && shownUnit === 'm') note = { text: `${text} m = ${formatDim(parsed.cm, 'cm')} cm` };
  else if (laserOn) note = { text: 'Naciśnij pomiar na dalmierzu – wynik wpisze się sam' };

  return createPortal(
    <div className="sheet-backdrop dimkp-backdrop" onPointerDown={(e) => e.target === e.currentTarget && done()}>
      <div className="sheet dimkp" role="dialog" aria-modal="true" aria-label={label}>
        <div className="dimkp-head">
          <span className="dimkp-label">{label}</span>
          <button type="button" className="dimkp-x" aria-label="Zamknij" onClick={close}>
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        {picture && <div className="dimkp-pic">{picture}</div>}

        <div key={shake} className={`dimkp-tape ${shake ? 'shake' : ''} ${note?.error ? 'invalid' : ''}`}>
          <output className={`dimkp-value ${fresh ? 'fresh' : ''}`} aria-live="polite" aria-label={`${label}: ${text || 'puste'} ${shownUnit}`}>
            {text || '0'}
            {!fresh && <span className="dimkp-caret" aria-hidden />}
          </output>
          <div className="dimkp-units" role="radiogroup" aria-label="Jednostka">
            {UNITS.map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={shownUnit === u}
                className={shownUnit === u ? 'on' : ''}
                onClick={() => pickUnit(u)}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <p className={`dimkp-note ${note?.error ? 'error' : note?.warn ? 'warn' : ''}`} role={note?.error ? 'alert' : undefined}>
          {note?.text ?? '\u00a0'}
        </p>

        {laser.status !== 'unsupported' && (
          <button
            type="button"
            className={`dimkp-laser ${laserOn ? 'on' : ''}`}
            disabled={laserBusy || laserOn}
            onClick={() => connectLaser()}
          >
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
              <rect x="3" y="7" width="12" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M15 12h6M18 9.5l3 2.5-3 2.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span>{laserOn ? `Dalmierz gotowy${laser.deviceName ? ` – ${laser.deviceName}` : ''}` : laserBusy ? 'Łączenie z dalmierzem…' : 'Zmierz dalmierzem'}</span>
          </button>
        )}

        <div className="dimkp-keys">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className="dimkp-key"
              aria-label={k === 'back' ? 'Usuń cyfrę' : k === ',' ? 'Przecinek' : k}
              onClick={() => press(k)}
            >
              {k === 'back' ? (
                <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden>
                  <path d="M8 5h13v14H8l-6-7zM12 9l6 6M18 9l-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : (
                k
              )}
            </button>
          ))}
        </div>

        {onNext && nextLabel ? (
          <div className="dimkp-actions">
            <button type="button" className="btn dimkp-done" onClick={() => done()}>
              Gotowe
            </button>
            <button type="button" className={`btn primary dimkp-next ${blocked ? 'off' : ''}`} aria-disabled={blocked} onClick={() => done(onNext)}>
              Dalej: {nextLabel.toLowerCase()}
            </button>
          </div>
        ) : (
          <button type="button" className={`btn primary dimkp-next ${blocked ? 'off' : ''}`} aria-disabled={blocked} onClick={() => done()}>
            Gotowe
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
