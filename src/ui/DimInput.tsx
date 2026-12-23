import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DimKeypad } from './DimKeypad';
import './dimKeypad.css';
import { type DimUnit, formatDim, guessUnit, parseDim } from './dimParse';
import { BurstDetector, parseMeterText } from './keyboardMeter';
import { isActiveMeasureTarget, setActiveMeasureTarget } from './measure';

interface Props {
  label: string;
  /** wartość w cm */
  value: number;
  onChange: (cm: number) => void;
  min?: number;
  max?: number;
  unit?: 'cm' | 'm';
  hint?: string;
  /** Mały rysunek nad dużą klawiaturą (np. przekrój z podświetlonym wymiarem), żeby było widać, co się wpisuje */
  picture?: ReactNode;
}

// ---------- telefon czy komputer ----------
const COARSE = '(pointer: coarse)';
const subscribeCoarse = (cb: () => void) => {
  if (typeof matchMedia !== 'function') return () => {};
  const m = matchMedia(COARSE);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
const isCoarse = () => typeof matchMedia === 'function' && matchMedia(COARSE).matches;
/** Ekran dotykowy jako główne wskazanie: zamiast klawiatury telefonu otwieramy dużą klawiaturę wymiaru */
export const useTouchKeypad = () => useSyncExternalStore(subscribeCoarse, isCoarse, () => false);

// ---------- „Dalej” do następnego pola wymiaru ----------
interface Slot {
  el: () => HTMLElement | null;
  label: string;
  open: () => void;
}
const slots = new Set<Slot>();
/** Grupa pól, między którymi prowadzi „Dalej”: najbliższy kontener z data-dim-group, karta albo arkusz */
const groupOf = (el: HTMLElement) => el.closest<HTMLElement>('[data-dim-group], .card, .sheet, form, section');

function nextSlot(from: Slot): Slot | undefined {
  const el = from.el();
  const group = el && groupOf(el);
  if (!el || !group) return undefined;
  let best: { s: Slot; el: HTMLElement } | undefined;
  for (const s of slots) {
    const e = s.el();
    if (s === from || !e || !group.contains(e) || groupOf(e) !== group) continue;
    if (!(el.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
    if (!best || e.compareDocumentPosition(best.el) & Node.DOCUMENT_POSITION_FOLLOWING) best = { s, el: e };
  }
  return best?.s;
}

/**
 * Pole wymiaru. Przyjmuje „2,5”, „2.5 m”, „250”, „250 cm” albo „2450 mm”; jednostkę bez dopisku zgaduje dimParse.ts
 * (w polu w metrach: z przecinkiem lub poniżej 10 = m, od 10 = cm) i pokazuje ją od razu przy polu.
 * Na telefonie otwiera dużą klawiaturę (DimKeypad) z wyborem jednostki i przyciskiem dalmierza.
 * Gdy pole (albo jego klawiatura) jest aktywne, trafia do niego pomiar z dalmierza Bluetooth (measure.ts)
 * albo wynik „wpisany” przez dalmierz udający klawiaturę (keyboardMeter.ts).
 */
export function DimInput({ label, value, onChange, min = 1, max = 100000, unit = 'cm', hint, picture }: Props) {
  const id = useId();
  const touch = useTouchKeypad();
  const show = (cm: number) => formatDim(cm, unit);
  const [text, setText] = useState(show(value));
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [next, setNext] = useState<Slot | undefined>(undefined);
  const [focused, setFocused] = useState(false);
  const focusedRef = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const tap = useRef<HTMLButtonElement>(null);
  const burst = useRef(new BurstDetector());
  const burstTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const listener = useRef((cm: number) => {
    setText(show(cm));
    onChangeRef.current(cm);
  });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // miejsce w kolejce „Dalej”
  const slot = useRef<Slot>({ el: () => tap.current ?? input.current, label, open: () => {} });
  slot.current.label = label;
  slot.current.open = () => {
    setNext(nextSlot(slot.current));
    setOpen(true);
    requestAnimationFrame(() => tap.current?.scrollIntoView({ block: 'nearest' }));
  };
  useEffect(() => {
    const s = slot.current;
    slots.add(s);
    return () => void slots.delete(s);
  }, []);

  // po zniknięciu pola pomiar z dalmierza nie może już do niego trafić
  useEffect(() => {
    const l = listener.current;
    return () => {
      if (isActiveMeasureTarget(l)) setActiveMeasureTarget(null);
      clearTimeout(burstTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!focusedRef.current) setText(show(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, unit]);

  const rangeError = () => `Dozwolony zakres: ${show(min)}–${show(max)} ${unit}`;

  const commit = (s: string) => {
    clearTimeout(burstTimer.current);
    const fromMeter = burst.current.isBurst(s);
    burst.current.reset();
    const v = fromMeter ? parseMeterText(s) : (parseDim(s, unit, min, max)?.cm ?? null);
    if (v === null) {
      setError(unit === 'm' ? 'Wpisz liczbę, np. 2,5 (m) albo 250 (cm)' : 'Wpisz liczbę, np. 60 (cm)');
      return;
    }
    // po zatwierdzeniu pole pokazuje wartość w swojej jednostce („260” w polu m → „2,6”)
    setText(show(v));
    if (fromMeter) navigator.vibrate?.(30);
    if (v < min || v > max) {
      setError(rangeError());
      return;
    }
    setError(null);
    onChange(v);
  };

  // jednostka, w jakiej pole rozumie wpisywany tekst (np. „260” w polu w metrach → cm)
  const liveUnit: DimUnit = focused && text.trim() ? guessUnit(text, unit, min, max) : unit;
  const live = focused ? parseDim(text, unit, min, max) : null;
  const liveOut = !!live && (live.cm < min || live.cm > max);
  const liveNote = liveOut ? rangeError() : live && liveUnit !== unit ? `${formatDim(live.cm, live.unit)} ${live.unit} = ${show(live.cm)} ${unit}` : null;
  const msg = error ?? liveNote ?? hint;

  if (touch) {
    return (
      <div className={`field ${error ? 'invalid' : ''}`}>
        <label htmlFor={id}>{label}</label>
        <button
          id={id}
          ref={tap}
          type="button"
          className={`input-unit dim-tap ${open ? 'open' : ''}`}
          aria-haspopup="dialog"
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          onClick={() => slot.current.open()}
        >
          <span className="dim-tap-value">{text}</span>
          <span className="unit">{unit}</span>
        </button>
        {(error || hint) && (
          <small id={`${id}-msg`} className={error ? 'error' : 'hint'}>
            {error ?? hint}
          </small>
        )}
        {open && (
          <DimKeypad
            label={label}
            picture={picture}
            value={value}
            unit={unit}
            min={min}
            max={max}
            onCommit={(cm) => {
              setText(show(cm));
              setError(null);
              onChange(cm);
            }}
            onClose={() => {
              setOpen(false);
              tap.current?.focus({ preventScroll: true });
            }}
            nextLabel={next?.label}
            onNext={
              next &&
              (() => {
                setOpen(false);
                next.open();
              })
            }
          />
        )}
      </div>
    );
  }

  return (
    <div className={`field ${error ? 'invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="input-unit">
        <input
          id={id}
          ref={input}
          inputMode="decimal"
          value={text}
          onFocus={(e) => {
            focusedRef.current = true;
            setFocused(true);
            setActiveMeasureTarget(listener.current);
            burst.current.reset();
            e.target.select();
          }}
          onBlur={() => {
            focusedRef.current = false;
            setFocused(false);
            commit(text);
          }}
          onChange={(e) => {
            const t = e.target.value;
            setText(t);
            clearTimeout(burstTimer.current);
            if (burst.current.isBurst(t)) {
              // wpis z dalmierza-klawiatury: bez Entera/Taba zatwierdzamy po chwili ciszy i zaznaczamy tekst,
              // żeby kolejny pomiar zastąpił wartość zamiast się dopisać
              burstTimer.current = setTimeout(() => {
                if (!focusedRef.current) return;
                commit(t);
                requestAnimationFrame(() => input.current?.select());
              }, 300);
              return;
            }
            const v = parseDim(t, unit, min, max)?.cm;
            if (v !== undefined && v >= min && v <= max) {
              setError(null);
              onChange(v);
            }
          }}
          onKeyDown={(e) => {
            if (e.key.length === 1) burst.current.key(e.timeStamp || performance.now());
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          aria-invalid={!!error}
          aria-describedby={msg ? `${id}-msg` : undefined}
        />
        <span className={`unit ${liveUnit !== unit ? 'guessed' : ''}`}>{liveUnit}</span>
      </div>
      {msg && (
        <small id={`${id}-msg`} className={error || liveOut ? 'error' : 'hint'}>
          {msg}
        </small>
      )}
    </div>
  );
}
