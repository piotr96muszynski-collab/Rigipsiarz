import { useState } from 'react';
import { describeLeica, isLeicaCharacteristic, LEICA_MEASURE } from '../device/leica';
import { ENABLE_SYNC, floatCandidates, fromHex, parseFrame, toHex } from '../device/bosch';
import { connectLaser, disconnectLaser, laser, type LogEntry, send } from '../device/laser';
import { getBluetooth } from '../device/webBluetooth';
import { DimInput } from './DimInput';
import { fmtMeters, useLaser, useLaserLog } from './useLaser';
import { Icon } from './Icon';
import './laser.css';

const time = (t: number) => new Date(t).toLocaleTimeString('pl-PL', { hour12: false }) + '.' + String(t % 1000).padStart(3, '0');

function describe(bytes: Uint8Array, uuid?: string): string[] {
  const out: string[] = [];
  const leica = uuid ? describeLeica(uuid, bytes) : null;
  if (leica) out.push(leica);
  const f = uuid && isLeicaCharacteristic(uuid) ? null : parseFrame(bytes);
  if (f) {
    out.push(
      `ramka Bosch: polecenie 0x${f.cmd.toString(16).toUpperCase()}, ${f.payload.length} B danych, CRC ${f.crcOk ? 'OK' : 'niezgodne'}` +
        (f.mode !== undefined ? `, tryb 0x${f.mode.toString(16).toUpperCase()}` : '') +
        (f.meters !== undefined ? `, odległość ${f.meters.toFixed(4)} m` : ''),
    );
  }
  const c = floatCandidates(bytes);
  if (c.length) out.push('float32 LE: ' + c.map((x) => `[${x.offset}] ${x.meters} m`).join(', '));
  return out;
}

function entryText(e: LogEntry) {
  const dir = e.kind === 'in' ? '←' : e.kind === 'out' ? '→' : e.kind === 'error' ? '!' : '·';
  return `${time(e.at)} ${dir} ${e.char ? e.char + ' ' : ''}${e.bytes ? toHex(e.bytes) : (e.text ?? '')}`;
}

const TITLE: Record<string, string> = {
  unsupported: 'Ta przeglądarka nie połączy się z dalmierzem',
  idle: 'Dalmierz niepołączony',
  connecting: 'Łączenie…',
  reconnecting: 'Ponowne łączenie…',
  connected: 'Połączono',
};

/**
 * Ekran dalmierza: połączenie, próbny pomiar i – schowane niżej – narzędzia do sprawdzenia protokołu
 * na konkretnym egzemplarzu (dziennik ramek, własne bajty, dodatkowe usługi BLE).
 */
export function LaserDiagnostics({ onClose }: { onClose: () => void }) {
  const s = useLaser();
  const log = useLaserLog();
  const [hex, setHex] = useState(toHex(ENABLE_SYNC));
  const leica = s.brand === 'leica';
  const [extra, setExtra] = useState('');
  const [test, setTest] = useState(0);
  const [copied, setCopied] = useState(false);
  const supported = !!getBluetooth();
  const connected = s.status === 'connected';
  const busy = s.status === 'connecting' || s.status === 'reconnecting';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const bytes = fromHex(hex);
  const extraServices = extra
    .split(/[\s,]+/)
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

  const copy = async () => {
    const text = [`Rigipsiarz – dziennik dalmierza (${s.deviceName ?? 'brak nazwy'}, protokół: ${s.brand ?? 'nierozpoznany'})`, navigator.userAgent, ...log.map(entryText)].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt('Skopiuj dziennik:', text);
    }
  };

  return (
    <div className="nc lz">
      <header className="nc-top">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Wstecz">
          <Icon name="back" size={26} width={2.4} />
        </button>
        <h1>Dalmierz</h1>
      </header>

      <main className="nc-main">
        <section className={`lz-status ${s.status}`} role="status">
          <span className="lz-ico" aria-hidden>
            <Icon name="laser" size={30} width={2.2} />
          </span>
          <span className="lz-state">
            <strong>{TITLE[s.status]}</strong>
            {connected && <small>{s.deviceName ?? 'dalmierz bez nazwy'}{s.diagnostic ? ' · tryb diagnostyczny' : ''}</small>}
            {s.status === 'idle' && !s.error && <small>Wymiary możesz też wpisywać ręcznie</small>}
          </span>
        </section>
        {s.error && <p className="lz-error">{s.error}</p>}

        {!supported && (
          <p className="lz-text">
            {ios
              ? 'Na iPhonie i iPadzie przeglądarki nie łączą się z urządzeniami Bluetooth. Wpisuj wymiary ręcznie albo użyj dalmierza w trybie klawiatury (opis niżej).'
              : 'Dalmierz łączy się w Chrome na Androidzie oraz w Chrome lub Edge na komputerze. Otwórz w nich aplikację.'}
          </p>
        )}

        {supported &&
          (connected || s.status === 'reconnecting' ? (
            <button type="button" className="btn lz-big" onClick={disconnectLaser}>
              Rozłącz dalmierz
            </button>
          ) : (
            <button type="button" className="btn primary lz-big" disabled={busy} onClick={() => connectLaser({ extraServices })}>
              {busy ? 'Łączenie…' : 'Połącz dalmierz'}
            </button>
          ))}

        {supported && !connected && (
          <ol className="lz-steps">
            <li>Włącz dalmierz i Bluetooth na nim (na ekranie dalmierza pojawi się znaczek Bluetooth).</li>
            <li>Zamknij aplikację producenta (Bosch MeasureOn, Leica DISTO Plan) – dalmierz łączy się tylko z jednym telefonem.</li>
            <li>Naciśnij „Połącz dalmierz” i wybierz go z listy.</li>
          </ol>
        )}

        <section className="lz-card">
          <h2>Sprawdź pomiar</h2>
          <div className={`lz-reading ${s.last ? '' : 'empty'}`} aria-live="polite">
            {s.last ? fmtMeters(s.last.cm) : '–,––– m'}
          </div>
          <p className="lz-text">
            {s.last
              ? `Ostatni pomiar o ${time(s.last.at).slice(0, 8)}${s.last.inserted ? ', wpisany do pola' : ''}.`
              : connected
                ? 'Naciśnij pomiar na dalmierzu – wynik pokaże się tutaj.'
                : 'Po połączeniu zmierz cokolwiek – wynik pokaże się tutaj.'}
          </p>
          <DimInput label="Pole próbne – dotknij, potem zmierz" value={test} onChange={setTest} min={0} unit="m" hint="Tak samo działa każde pole wymiaru w aplikacji." />
        </section>

        <details className="lz-fold">
          <summary>Jakie dalmierze działają</summary>
          <div className="lz-fold-body">
            <p className="lz-text">
              <strong>Bosch</strong> PLR 30 C, 40 C, 50 C i GLM 50 C – sprawdzony na PLR 30 C.
            </p>
            <p className="lz-text">
              <strong>Leica DISTO</strong> z Bluetooth (D1, D110, D2, X3, X4, D510, D810 i inne) – zrobione według opisu producenta, jeszcze
              niesprawdzone na prawdziwym dalmierzu.
            </p>
            <p className="lz-text">
              <strong>Dalmierz w trybie klawiatury</strong> (Leica, Stabila, Hilti i inne): nie łącz go tutaj. Sparuj go w ustawieniach
              Bluetooth telefonu, dotknij pole wymiaru i zmierz – wynik wpisze się jak z klawiatury. Działa też na iPhonie.
            </p>
          </div>
        </details>

        <details className="lz-fold">
          <summary>Nie działa? Wyślij dziennik</summary>
          <div className="lz-fold-body">
            <p className="lz-text">
              Połącz dalmierz, zmierz coś, a potem skopiuj dziennik i wyślij go autorowi aplikacji. Z dziennika widać, co dalmierz
              naprawdę wysyła{log.length ? ` (zapisanych wpisów: ${log.length})` : ''}.
            </p>
            <div className="lz-row">
              <button type="button" className="btn" onClick={copy} disabled={!log.length}>
                {copied ? 'Skopiowano' : 'Kopiuj dziennik'}
              </button>
              <button type="button" className="btn ghost" onClick={laser.clearLog} disabled={!log.length}>
                Wyczyść
              </button>
            </div>
          </div>
        </details>

        <details className="lz-fold">
          <summary>Dla zaawansowanych</summary>
          <div className="lz-fold-body">
            <button type="button" className="btn" disabled={!supported || busy} onClick={() => connectLaser({ diagnostic: true, extraServices })}>
              Połącz – wszystkie urządzenia
            </button>
            <small className="hint">
              Pokazuje każde urządzenie Bluetooth w pobliżu i nasłuchuje wszystkich charakterystyk – gdy dalmierza nie ma na zwykłej liście.
            </small>
            <div className="field">
              <label htmlFor="diag-svc">Dodatkowe usługi BLE (UUID)</label>
              <input id="diag-svc" className="diag-input" value={extra} onChange={(e) => setExtra(e.target.value)} spellCheck={false} placeholder="np. 0000fff0-0000-1000-8000-00805f9b34fb" />
              <small className="hint">Przeglądarka pokazuje tylko usługi zgłoszone przed połączeniem. Wpisz przed „Połącz”.</small>
            </div>
            <div className="field">
              <label htmlFor="diag-hex">Wyślij bajty (hex)</label>
              <div className="diag-row">
                <input id="diag-hex" className="diag-input" value={hex} onChange={(e) => setHex(e.target.value)} spellCheck={false} autoCapitalize="characters" />
                <button type="button" className="btn" disabled={!connected || !bytes} onClick={() => bytes && send(bytes)}>
                  Wyślij
                </button>
              </div>
              <small className="hint">
                Bosch: C0 55 02 01 00 1A włącza przesyłanie pomiarów (aplikacja wysyła to sama po połączeniu). Leica: 67 („g”) mierzy z
                telefonu.
              </small>
              {leica && hex !== toHex(LEICA_MEASURE) && (
                <button type="button" className="btn ghost small" onClick={() => setHex(toHex(LEICA_MEASURE))}>
                  Wstaw polecenie Leica „zmierz”
                </button>
              )}
            </div>
            <h3 className="lz-sub">Dziennik ({log.length})</h3>
            {log.length === 0 ? (
              <p className="lz-text">Brak danych. Połącz dalmierz i wykonaj pomiar.</p>
            ) : (
              <ol className="diag-log">
                {[...log].reverse().map((e) => (
                  <li key={e.id} className={e.kind}>
                    <code>{entryText(e)}</code>
                    {e.kind === 'in' && e.bytes && describe(e.bytes, e.uuid).map((d, i) => <small key={i}>{d}</small>)}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </details>
      </main>
    </div>
  );
}
