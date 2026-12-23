// Ekran startowy: projekty, jeden duży przycisk „Nowe wyliczenie” pod kciukiem; ustawienia pod zębatką.

import { useEffect, useState } from 'react';
import type { BoardLengthPref } from '../calc/boardLength';
import type { AppProfileLengths } from '../calc/profileLength';
import { createProject, sampleProject } from '../model/factory';
import type { Project } from '../model/types';
import type { ProjectFile } from '../storage/projectFile';
import { Icon } from './Icon';
import { LaserButton } from './LaserButton';
import { NewCalc } from './NewCalc';
import { BackupNote, OpenFileTile } from './ProjectFile';
import { ProjectList } from './ProjectList';
import { AppSettingsGroup, useOpenRow } from './Settings';
import { useBack } from './back';
import './home.css';


interface Props {
  projects: Project[] | null;
  quick: boolean;
  setQuick: (v: boolean) => void;
  onOpen: (p: Project) => void;
  onSelect: (id: string) => void;
  onDelete: (p: Project) => void;
  onDuplicate: (p: Project) => void;
  onRename: (p: Project, name: string) => void;
  onSaveFile: (p: Project) => void;
  onBackup: () => void;
  lastBackup: number | undefined;
  onImport: (file: ProjectFile, save: Project[]) => Promise<void>;
  onOpenCatalog: () => void;
  appBoardLen: BoardLengthPref;
  setAppBoardLen: (v: BoardLengthPref) => void;
  appProfileLen: AppProfileLengths;
  setAppProfileLen: (v: AppProfileLengths) => void;
}

export function Home(props: Props) {
  const { projects, quick, setQuick, onOpen, onSelect, onImport } = props;
  const [settings, setSettings] = useState(false);
  useBack(quick, () => setQuick(false));
  useBack(settings, () => setSettings(false));
  // po powrocie z projektu, wyliczenia albo ustawień start zaczyna się od góry
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [quick, settings]);

  const fileProps = { local: projects ?? [], onOpen, onSelect, onImport };

  if (quick)
    return (
      <NewCalc
        onCreate={onOpen}
        onCancel={() => setQuick(false)}
        onBlank={() => onOpen(createProject())}
        fileRow={
          <OpenFileTile
            {...fileProps}
            trigger={(open) => (
              <button type="button" className="nc-row" onClick={open}>
                <Icon name="download" />
                <span>Wczytaj pomiar z PomierzTu albo plik projektu</span>
                <Icon name="chevR" size={20} />
              </button>
            )}
          />
        }
      />
    );

  if (settings) return <AppSettings {...props} onClose={() => setSettings(false)} />;

  const empty = projects !== null && projects.length === 0;

  return (
    <main className="home2">
      <header className="home2-head">
        <span className="logo2" aria-hidden>
          <svg viewBox="0 0 40 40" width="40" height="40">
            <rect x="1.5" y="1.5" width="37" height="37" rx="5" fill="var(--primary)" stroke="var(--primary-ink)" strokeWidth="3" />
            <path d="M14 2v36M26 2v36" stroke="var(--primary-ink)" strokeWidth="3" />
          </svg>
        </span>
        <div className="title">
          <h1>Rigipsiarz</h1>
          <span>Działa bez internetu</span>
        </div>
        <LaserButton />
        <button type="button" className="icon-btn" aria-label="Ustawienia" onClick={() => setSettings(true)}>
          <Icon name="gear" size={26} />
        </button>
      </header>

      {empty ? (
        <section className="home2-welcome">
          <h2>Policz materiały na suchą zabudowę</h2>
          <p>Wpisz wymiary ściany, pokoju, sufitu albo poddasza – dostaniesz listę zakupów, rozkład płyt i rysunki montażowe.</p>
          <button type="button" className="link-btn" onClick={() => onOpen(sampleProject())}>
            Zobacz przykład: pokój z garderobą
          </button>
        </section>
      ) : (
        <section className="home2-projects">
          <h2>Twoje projekty</h2>
          {projects === null ? (
            <p className="muted">Wczytywanie…</p>
          ) : (
            <ProjectList projects={projects} onSelect={onSelect} onDelete={props.onDelete} onDuplicate={props.onDuplicate} onRename={props.onRename} onSaveFile={props.onSaveFile} />
          )}
        </section>
      )}

      <nav className="home2-more" aria-label="Więcej">
        <OpenFileTile
          {...fileProps}
          trigger={(open) => (
            <button type="button" className="nc-row" onClick={open}>
              <Icon name="folder" />
              <span>
                Otwórz z pliku
                <small>projekt z innego telefonu, kopia albo pomiar z PomierzTu</small>
              </span>
              <Icon name="chevR" size={20} />
            </button>
          )}
        />
        <button type="button" className="nc-row" onClick={props.onOpenCatalog}>
          <Icon name="book" />
          <span>
            Katalog systemów
            <small>Rigips, Knauf, Norgips, Siniat, ATLAS – zużycie na m², systemy własne</small>
          </span>
          <Icon name="chevR" size={20} />
        </button>
      </nav>

      {!empty && projects !== null && <BackupNote lastBackup={props.lastBackup} onBackup={props.onBackup} />}

      <footer className="home2-bottom">
        <button type="button" className="btn primary home2-new" onClick={() => setQuick(true)}>
          <Icon name="plus" size={26} width={2.6} />
          Nowe wyliczenie
        </button>
      </footer>
    </main>
  );
}

/** Ustawienia całej aplikacji (pod zębatką na starcie) – te same wiersze co w projekcie */
function AppSettings({ appBoardLen, setAppBoardLen, appProfileLen, setAppProfileLen, onOpenCatalog, onClose }: Props & { onClose: () => void }) {
  const ctx = useOpenRow();
  return (
    <div className="nc">
      <header className="nc-top">
        <button type="button" className="icon-btn" aria-label="Wstecz" onClick={onClose}>
          <Icon name="back" size={26} width={2.4} />
        </button>
        <h1>Ustawienia</h1>
      </header>
      <main className="nc-main home2-settings">
        <div className="settings-page">
          <AppSettingsGroup
            appBoardLen={appBoardLen}
            setAppBoardLen={setAppBoardLen}
            appProfileLen={appProfileLen}
            setAppProfileLen={setAppProfileLen}
            onOpenCatalog={onOpenCatalog}
            ctx={ctx}
          />
        </div>
      </main>
    </div>
  );
}
