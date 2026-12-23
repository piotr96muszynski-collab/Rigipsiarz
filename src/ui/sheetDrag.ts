import { useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';

/**
 * Przeciąganie wysuwanych paneli za kreskę (uchwyt) i nagłówek – jak w aplikacjach na telefonie:
 * w dół zwija lub zamyka panel, w górę rozwija. Krótkie dotknięcie działa dalej jak kliknięcie.
 */

/** od tylu px ruch palca to przeciąganie, a nie dotknięcie */
export const DRAG_START_PX = 8;
/** tyle trzeba przeciągnąć, żeby panel się zwinął / rozwinął */
export const DRAG_DECIDE_PX = 48;
/** szybkie machnięcie (px/ms) wystarcza nawet na krótkim odcinku */
export const FLICK_SPEED = 0.5;
const FLICK_MIN_PX = 16;

/** Co zrobić po puszczeniu palca: dy > 0 to ruch w dół, ms – czas przeciągania */
export function sheetDragAction(dy: number, ms: number): 'up' | 'down' | null {
  const dist = Math.abs(dy);
  const fast = dist >= FLICK_MIN_PX && dist / Math.max(ms, 1) >= FLICK_SPEED;
  if (dist < DRAG_DECIDE_PX && !fast) return null;
  return dy > 0 ? 'down' : 'up';
}

/** Przesunięcie panelu za palcem: w stronę, w którą coś się stanie – w pełni, w drugą – lekki opór */
export function sheetFollow(dy: number, canUp: boolean, canDown: boolean): number {
  if (dy > 0) return canDown ? dy : Math.min(dy / 4, 12);
  return canUp ? Math.max(dy / 2, -60) : Math.max(dy / 4, -12);
}

/** only – selektor CSS (dla elementu pod palcem): przeciąganie zaczyna się tylko tam, np. na nagłówku panelu */
type Opts = { onUp?: () => void; onDown?: () => void; only?: string };

export function useSheetDrag({ onUp, onDown, only }: Opts) {
  const start = useRef<{ id: number; y: number; t: number; dragging: boolean } | null>(null);
  const [offset, setOffset] = useState(0);
  const cbs = useRef<Opts>({});
  cbs.current = { onUp, onDown };

  const end = (e: ReactPointerEvent, cancel: boolean) => {
    const s = start.current;
    if (!s || s.id !== e.pointerId) return;
    start.current = null;
    setOffset(0);
    if (!s.dragging) return;
    // po przeciągnięciu nie klikamy w to, nad czym puszczono palec
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 0);
    if (cancel) return;
    const a = sheetDragAction(e.clientY - s.y, performance.now() - s.t);
    if (a === 'up') cbs.current.onUp?.();
    if (a === 'down') cbs.current.onDown?.();
  };

  const handleProps = {
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (only && !(e.target as Element).matches?.(only)) return;
      start.current = { id: e.pointerId, y: e.clientY, t: performance.now(), dragging: false };
    },
    onPointerMove: (e: ReactPointerEvent) => {
      const s = start.current;
      if (!s || s.id !== e.pointerId) return;
      const dy = e.clientY - s.y;
      if (!s.dragging) {
        if (Math.abs(dy) < DRAG_START_PX) return;
        s.dragging = true;
        (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      }
      setOffset(sheetFollow(dy, !!cbs.current.onUp, !!cbs.current.onDown));
    },
    onPointerUp: (e: ReactPointerEvent) => end(e, false),
    onPointerCancel: (e: ReactPointerEvent) => end(e, true),
  };

  const sheetStyle: CSSProperties | undefined = offset ? { transform: `translateY(${offset}px)`, transition: 'none' } : undefined;
  return { handleProps, sheetStyle };
}
