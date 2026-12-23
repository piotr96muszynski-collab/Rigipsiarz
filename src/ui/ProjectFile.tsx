import { useRef, useState, type ReactNode } from 'react';
import { importPomiar, parsePomiar } from '../import/pomiar';
import type { Project } from '../model/types';
import {
  importStatus,
  isProjectFileText,
  parseProjectFile,
  planBackupRestore,
  projectFileName,
  serializeProjectFile,
  asImportedCopy,
  type ImportStatus,
  type ProjectFile,
} from '../storage/projectFile';
import { useBack } from './back';
import './projectFile.css';

// Zapis projektu do pliku i otwieranie pliku (projekt Rigipsiarza, kopia wszystkich projektów albo pomiar z PomierzTu).
// Wszystko dzieje się na urządzeniu: plik nie jest nigdzie wysyłany, chyba że użytkownik sam wybierze „Wyślij”.

function toFile(f: ProjectFile): File {
  return new File([serializeProjectFile(f)], projectFileName(f), { type: 'application/json' });
}

/** Czy telefon pozwala wysłać ten plik przez menu udostępniania (WhatsApp, e-mail, Dysk…) */
function canShare(file: File): boolean {
  try {
    return !!navigator.canShare?.({ files: [file] });
  } catch {
    return false;
  }
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fmtWhen = (t: number) =>
  new Date(t).toLocaleString('pl-PL', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Okno „Zapisz do pliku”: pobranie pliku albo wysłanie go przez menu udostępniania telefonu */
export function SaveFileSheet({ file, onClose, onSaved }: { file: ProjectFile; onClose: () => void; onSaved?: () => void }) {
  useBack(true, onClose);
  const [f] = useState(() => toFile(file));
  const [done, setDone] = useState<null | 'download' | 'share'>(null);
  const [error, setError] = useState<string | null>(null);
  const backup = file.kind === 'kopia';
  const n = file.projects.length;

  const share = async () => {
    setError(null);
    try {
      await navigator.share({ files: [f], title: f.name });
      setDone('share');
      onSaved?.();
    } catch (e) {
      // anulowanie przez użytkownika to nie błąd
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setError('Nie udało się wysłać. Użyj „Zapisz plik”.');
    }
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet file-sheet" role="dialog" aria-label="Zapisz do pliku" onClick={(e) => e.stopPropagation()}>
        <p className="sheet-title">{backup ? 'Kopia wszystkich projektów' : `Zapisz „${file.projects[0]?.name}” do pliku`}</p>
        {done ? (
          <>
            <p className="file-done" role="status">
              {done === 'download' ? (
                <>
                  Zapisano plik <strong>{f.name}</strong> (zwykle w folderze Pobrane).
                </>
              ) : (
                <>Plik wysłany.</>
              )}
            </p>
            <p className="muted small">
              Na drugim telefonie lub komputerze otwórz Rigipsiarza i stuknij <strong>Otwórz z pliku</strong>.
            </p>
            <button className="btn primary" onClick={onClose}>
              Gotowe
            </button>
          </>
        ) : (
          <>
            <p className="muted small">
              {backup
                ? `${n} ${n === 1 ? 'projekt' : n < 5 ? 'projekty' : 'projektów'}, systemy własne i wpisane ceny w jednym pliku. Trzymaj go na Dysku, w mailu albo na komputerze – po zmianie telefonu wczytasz wszystko z powrotem.`
                : 'Plik otworzysz na innym telefonie lub komputerze, np. pomiar z budowy wieczorem na laptopie. Możesz go też wysłać koledze.'}
            </p>
            {canShare(f) && (
              <button className="btn primary" onClick={share}>
                Wyślij… (WhatsApp, e-mail, Dysk)
              </button>
            )}
            <button
              className={`btn ${canShare(f) ? '' : 'primary'}`}
              onClick={() => {
                download(f);
                setDone('download');
                onSaved?.();
              }}
            >
              Zapisz plik na tym urządzeniu
            </button>
            {error && (
              <p className="file-error" role="alert">
                {error}
              </p>
            )}
            <button className="btn ghost" onClick={onClose}>
              Anuluj
            </button>
          </>
        )}
      </div>
    </div>
  );
}

type Pending =
  | { type: 'error'; text: string }
  | { type: 'pomiar'; project: Project; warnings: string[] }
  | { type: 'conflict'; file: ProjectFile; project: Project; status: ImportStatus; local: Project }
  | { type: 'restored'; added: number; updated: number; skipped: number };

interface OpenProps {
  /** Projekty na tym urządzeniu */
  local: Project[];
  /** Zapisuje projekt i go otwiera */
  onOpen: (p: Project) => void;
  /** Otwiera projekt, który już jest na urządzeniu */
  onSelect: (id: string) => void;
  /** Dokłada systemy własne i ceny z pliku, zapisuje podane projekty i odświeża listę */
  onImport: (file: ProjectFile, save: Project[]) => Promise<void>;
  /** Własny przycisk otwierający wybór pliku (brak = kafel „Otwórz z pliku”) */
  trigger?: (open: () => void) => ReactNode;
}

/**
 * Kafel „Otwórz z pliku”: projekt zapisany w Rigipsiarzu (z innego urządzenia),
 * kopia wszystkich projektów albo pomiar .pomiar.json z PomierzTu.
 */
export function OpenFileTile({ local, onOpen, onSelect, onImport, trigger }: OpenProps) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const close = () => setPending(null);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setPending(null);
    let text: string;
    try {
      text = await file.text();
    } catch {
      setPending({ type: 'error', text: 'Nie udało się odczytać pliku.' });
      return;
    }
    try {
      if (isProjectFileText(text)) await openProjectFile(parseProjectFile(text));
      else {
        const res = importPomiar(parsePomiar(text));
        if (res.warnings.length) setPending({ type: 'pomiar', ...res });
        else onOpen(res.project);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      setPending({
        type: 'error',
        text: /^To nie jest plik pomiaru|JSON/.test(msg)
          ? 'To nie jest plik Rigipsiarza ani pomiar z PomierzTu. Wybierz plik kończący się na .rigipsiarz.json albo .pomiar.json.'
          : msg || 'Nie udało się wczytać pliku.',
      });
    }
  };

  const openProjectFile = async (file: ProjectFile) => {
    if (file.kind === 'kopia' || file.projects.length !== 1) {
      const plan = planBackupRestore(file, local);
      await onImport(file, plan.save);
      setPending({ type: 'restored', added: plan.added, updated: plan.updated, skipped: plan.skipped });
      return;
    }
    const p = file.projects[0];
    const status = importStatus(p, local);
    if (status === 'new') {
      await onImport(file, []);
      onOpen(p);
    } else if (status === 'same') {
      await onImport(file, []);
      onSelect(p.id);
    } else setPending({ type: 'conflict', file, project: p, status, local: local.find((l) => l.id === p.id)! });
  };

  return (
    <>
      {trigger ? (
        trigger(() => input.current?.click())
      ) : (
        <button className="tile" onClick={() => input.current?.click()}>
          <strong>Otwórz z pliku</strong>
          <span>Projekt zapisany na innym telefonie lub komputerze, kopia projektów albo pomiar z PomierzTu</span>
        </button>
      )}
      {/* bez „accept”: pliki z WhatsAppa czy maila mają różne typy i telefon by je wyszarzył */}
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          void pick(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
      {pending?.type === 'error' && (
        <div className="card import-note" role="alert">
          <p>{pending.text}</p>
          <button className="btn" onClick={close}>
            OK
          </button>
        </div>
      )}
      {pending?.type === 'pomiar' && (
        <div className="card import-note" role="status">
          <p>
            <strong>Zaimportowano „{pending.project.name}”.</strong> Sprawdź:
          </p>
          <ul>
            {pending.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          <button
            className="btn"
            onClick={() => {
              const p = pending.project;
              close();
              onOpen(p);
            }}
          >
            Otwórz projekt
          </button>
        </div>
      )}
      {pending?.type === 'restored' && (
        <div className="card import-note" role="status">
          <p>
            <strong>Wczytano kopię.</strong> {restoredText(pending)}
          </p>
          <button className="btn" onClick={close}>
            OK
          </button>
        </div>
      )}
      {pending?.type === 'conflict' && (
        <ConflictSheet
          pending={pending}
          onClose={close}
          onReplace={async () => {
            const { file, project } = pending;
            close();
            await onImport(file, [project]);
            onSelect(project.id);
          }}
          onKeepBoth={async () => {
            const { file, project } = pending;
            close();
            await onImport(file, []);
            onOpen(asImportedCopy(project));
          }}
        />
      )}
    </>
  );
}

function restoredText({ added, updated, skipped }: { added: number; updated: number; skipped: number }) {
  const parts: string[] = [];
  if (added) parts.push(`nowe projekty: ${added}`);
  if (updated) parts.push(`zaktualizowane: ${updated}`);
  if (skipped) parts.push(`bez zmian: ${skipped} (tutaj są takie same albo nowsze)`);
  return parts.length ? `${parts.join(', ')}.` : 'Plik nie zawierał projektów.';
}

function ConflictSheet({
  pending,
  onClose,
  onReplace,
  onKeepBoth,
}: {
  pending: Extract<Pending, { type: 'conflict' }>;
  onClose: () => void;
  onReplace: () => void;
  onKeepBoth: () => void;
}) {
  useBack(true, onClose);
  const fileNewer = pending.status === 'fileNewer';
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet file-sheet" role="dialog" aria-label="Projekt już jest na tym urządzeniu" onClick={(e) => e.stopPropagation()}>
        <p className="sheet-title">„{pending.project.name}” już jest na tym urządzeniu</p>
        <dl className="file-compare">
          <dt>W pliku</dt>
          <dd>
            zmieniony {fmtWhen(pending.project.updatedAt)}
            {fileNewer && <strong> · nowszy</strong>}
          </dd>
          <dt>Tutaj</dt>
          <dd>
            {pending.local.name !== pending.project.name && <>„{pending.local.name}”, </>}
            zmieniony {fmtWhen(pending.local.updatedAt)}
            {!fileNewer && <strong> · nowszy</strong>}
          </dd>
        </dl>
        <button className={`btn ${fileNewer ? 'primary' : ''}`} onClick={onReplace}>
          Zastąp wersją z pliku
        </button>
        <button className={`btn ${fileNewer ? '' : 'primary'}`} onClick={onKeepBoth}>
          Zachowaj obie (dodaj kopię)
        </button>
        <button className="btn ghost" onClick={onClose}>
          Anuluj
        </button>
      </div>
    </div>
  );
}

/** Przypomnienie na ekranie startowym: projekty są tylko w tej przeglądarce */
export function BackupNote({ lastBackup, onBackup }: { lastBackup: number | undefined; onBackup: () => void }) {
  return (
    <div className="backup-note">
      <p className="small">
        Projekty są zapisane tylko na tym urządzeniu.{' '}
        <span className="muted">{lastBackup ? `Ostatnia kopia: ${fmtWhen(lastBackup)}.` : 'Nie masz jeszcze kopii.'}</span>
      </p>
      <button className="btn small" onClick={onBackup}>
        Zapisz kopię do pliku
      </button>
    </div>
  );
}
