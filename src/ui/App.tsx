import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { calculateProject } from '../calc/materials';
import { appBoardLength, isBoardLengthPref, setAppBoardLength, setProjectBoardLength, setProjectBoardLengths, type BoardLengthPref } from '../calc/boardLength';
import { appProfileLengths, setAppProfileLengths, setProjectProfileLengths, type AppProfileLengths } from '../calc/profileLength';
import { PRODUCT_ALIASES, customSystems, setCustomSystems, type CustomCatalog } from '../catalog/rigips';
import { duplicateProject } from '../model/factory';
import { migrateKeys, type PriceBook } from '../model/prices';
import type { Project } from '../model/types';
import { deleteProject, getKV, getProject, listProjects, requestPersistence, saveProject, setKV } from '../storage/db';
import { CatalogView } from './CatalogView';
import { DrawingsPanel } from './DrawingsPanel';
import { FinishingPanel } from './FinishingPanel';
import { PlanTab } from './PlanTab';
import { UndoToast } from './ProjectList';
import { LaserButton } from './LaserButton';
import { BACK_ICON, NavIcon, SETTINGS_ICON, StageBar, StageRail, ViewSwitch } from './StageNav';
import { SUBVIEWS, stageOf, stagesFor, viewForStage, type StageId, type Tab } from './stages';
import { LaserDiagnostics } from './LaserDiagnostics';
import { Home } from './Home';
import { loadResume, saveResume } from './resume';
import './desktop.css';
import { AppSettingsGroup, DeleteProjectButton, ProjectSettingsGroup, useOpenRow } from './Settings';
import { ShoppingList } from './ShoppingList';
import { UpdatePrompt } from './UpdatePrompt';
import { useBack, useExitHint } from './back';
import { useImmersive } from './fullscreen';
import { useHistory } from './useHistory';
import { withLiningBacking } from '../model/backing';
import { refreshAutoName } from './projectName';

/** Po każdej zmianie: mur za okładziną i nazwa domyślna zgodna z wymiarami */
const normalizeProject = (p: Project) => refreshAutoName(withLiningBacking(p));
import { fmtNum } from './wallStyle';
import { SaveFileSheet } from './ProjectFile';
import { backupFile, mergeCustomSystems, mergePrices, projectFile, type ProjectFile } from '../storage/projectFile';
import { BUILD_INFO, versionLabel } from '../app/version';

// three.js ładujemy dopiero przy otwarciu widoku 3D (mniejszy start aplikacji; offline działa z pamięci podręcznej)
const View3D = lazy(() => import('../view3d/View3D'));

export function App() {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [quick, setQuick] = useState(false);
  const [prices, setPrices] = useState<PriceBook>({});
  const [catalogOpen, setCatalogOpen] = useState(false);
  /** Zmienia się po każdej zmianie systemów własnych – odświeża wyliczenia */
  const [catalogVersion, setCatalogVersion] = useState(0);
  // długość arkuszy płyt – ustawienie całej aplikacji (projekt może je nadpisać)
  const [appBoardLen, setAppBoardLen] = useState<BoardLengthPref>(appBoardLength());
  // długości profili – ustawienie całej aplikacji (projekt może je nadpisać na liście zakupów)
  const [appProfileLen, setAppProfileLen] = useState<AppProfileLengths>(appProfileLengths());
  const hash = useHash();
  // okno „Zapisz do pliku” (jeden projekt albo kopia wszystkich) i czas ostatniej kopii
  const [saveFile, setSaveFile] = useState<ProjectFile | null>(null);
  const [lastBackup, setLastBackup] = useState<number | undefined>(undefined);

  const refresh = useCallback(() => listProjects().then(setProjects).catch(() => setProjects([])), []);
  useEffect(() => {
    refresh();
    requestPersistence();
    getKV<PriceBook>('prices').then((p) => p && setPrices(migrateKeys(p, PRODUCT_ALIASES)));
    getKV<BoardLengthPref>('boardLength').then((v) => {
      if (!isBoardLengthPref(v)) return;
      setAppBoardLength(v);
      setAppBoardLen(v);
      setCatalogVersion((n) => n + 1);
    });
    getKV<AppProfileLengths>('profileLengths').then((v) => {
      if (!v) return;
      setAppProfileLengths(v);
      setAppProfileLen(appProfileLengths());
      setCatalogVersion((n) => n + 1);
    });
    getKV<number>('lastBackup').then((t) => typeof t === 'number' && setLastBackup(t));
    getKV<CustomCatalog>('customSystems').then((c) => {
      if (!c) return;
      setCustomSystems(c);
      setCatalogVersion((v) => v + 1);
    });
  }, [refresh]);

  const saveCustom = (c: CustomCatalog) => {
    setCustomSystems(c);
    setKV('customSystems', c);
    setCatalogVersion((v) => v + 1);
  };

  const saveBoardLen = (v: BoardLengthPref) => {
    setAppBoardLength(v);
    setAppBoardLen(v);
    setKV('boardLength', v);
    setCatalogVersion((n) => n + 1);
  };

  const saveProfileLen = (v: AppProfileLengths) => {
    setAppProfileLengths(v);
    setAppProfileLen(appProfileLengths());
    setKV('profileLengths', appProfileLengths());
    setCatalogVersion((n) => n + 1);
  };

  const setPrice = (key: string, value: number | undefined) =>
    setPrices((prev) => {
      const next = { ...prev };
      if (value === undefined) delete next[key];
      else next[key] = value;
      setKV('prices', next);
      return next;
    });

  const open = async (p: Project) => {
    await saveProject(p);
    await refresh();
    setQuick(false);
    setOpenId(p.id);
  };

  // usunięty projekt trzymamy w pamięci, żeby dało się go przywrócić przyciskiem Cofnij
  const [removed, setRemoved] = useState<Project | null>(null);
  const removedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const remove = async (p: Project) => {
    const latest = (await getProject(p.id)) ?? p;
    await deleteProject(p.id);
    if (openId === p.id) setOpenId(null);
    await refresh();
    setRemoved(latest);
    clearTimeout(removedTimer.current);
    removedTimer.current = setTimeout(() => setRemoved(null), 6000);
  };
  const undoRemove = async () => {
    if (!removed) return;
    clearTimeout(removedTimer.current);
    setRemoved(null);
    await saveProject(removed);
    await refresh();
  };
  const duplicate = async (p: Project) => {
    await saveProject(duplicateProject((await getProject(p.id)) ?? p));
    await refresh();
  };
  const rename = async (p: Project, name: string) => {
    const latest = (await getProject(p.id)) ?? p;
    await saveProject({ ...latest, name, autoName: false, updatedAt: Date.now() });
    await refresh();
  };

  const appVersion = versionLabel(BUILD_INFO);
  /** Otwarty projekt podajemy wprost (autozapis może być sekundę za ekranem); z listy – świeży z bazy */
  const saveProjectFile = (p: Project) => setSaveFile(projectFile(p, customSystems(), { app: appVersion }));
  const saveListedProjectFile = async (p: Project) => saveProjectFile((await getProject(p.id)) ?? p);
  const saveBackup = async () => setSaveFile(backupFile(await listProjects(), customSystems(), prices, { app: appVersion }));
  const onFileSaved = () => {
    if (saveFile?.kind !== 'kopia') return;
    const t = Date.now();
    setLastBackup(t);
    setKV('lastBackup', t);
  };
  /** Wczytanie pliku: najpierw systemy własne i ceny (wyliczenia ich potrzebują), potem projekty */
  const importFile = async (file: ProjectFile, save: Project[]) => {
    const m = mergeCustomSystems(customSystems(), file.customSystems);
    if (m.added) saveCustom(m.catalog);
    if (file.prices && Object.keys(file.prices).length)
      setPrices((prev) => {
        const next = mergePrices(prev, file.prices);
        setKV('prices', next);
        return next;
      });
    for (const p of save) await saveProject(p);
    await refresh();
  };

  const current = projects?.find((p) => p.id === openId);

  // po odświeżeniu (albo uśpieniu karty przez telefon) wracamy do otwartego projektu
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !projects) return;
    resumed.current = true;
    const r = loadResume();
    if (r && projects.some((p) => p.id === r.id)) setOpenId(r.id);
    else saveResume(null);
  }, [projects]);
  useEffect(() => {
    if (resumed.current && !openId) saveResume(null);
  }, [openId]);

  // przycisk Wstecz: najpierw zamyka katalog, potem diagnostykę dalmierza
  useBack(hash === '#dalmierz', () => {
    history.replaceState(history.state, '', location.pathname + location.search);
    window.dispatchEvent(new Event('hashchange'));
  });
  useBack(catalogOpen, () => setCatalogOpen(false));

  return (
    <div className="app">
      {catalogOpen && <CatalogView onClose={() => setCatalogOpen(false)} onSave={saveCustom} />}
      <div hidden={catalogOpen}>
      {hash === '#dalmierz' ? (
        <LaserDiagnostics onClose={() => (history.length > 1 ? history.back() : (location.hash = ''))} />
      ) : current ? (
        <ProjectView
          key={current.id}
          initial={current}
          prices={prices}
          setPrice={setPrice}
          catalogVersion={catalogVersion}
          appBoardLen={appBoardLen}
          setAppBoardLen={saveBoardLen}
          appProfileLen={appProfileLen}
          setAppProfileLen={saveProfileLen}
          onOpenCatalog={() => setCatalogOpen(true)}
          onClose={() => {
            setOpenId(null);
            refresh();
          }}
          onDelete={() => remove(current)}
          onSaveFile={saveProjectFile}
        />
      ) : (
        <Home
          projects={projects}
          quick={quick}
          setQuick={setQuick}
          onOpen={open}
          onSelect={setOpenId}
          onDelete={remove}
          onDuplicate={duplicate}
          onRename={rename}
          onSaveFile={saveListedProjectFile}
          onBackup={saveBackup}
          lastBackup={lastBackup}
          onImport={importFile}
          onOpenCatalog={() => setCatalogOpen(true)}
          appBoardLen={appBoardLen}
          setAppBoardLen={saveBoardLen}
          appProfileLen={appProfileLen}
          setAppProfileLen={saveProfileLen}
        />
      )}
      </div>
      {saveFile && <SaveFileSheet file={saveFile} onClose={() => setSaveFile(null)} onSaved={onFileSaved} />}
      {removed && <UndoToast name={removed.name} onUndo={undoRemove} onDismiss={() => setRemoved(null)} />}
      <UpdatePrompt />
      <ExitHint />
    </div>
  );
}

/** Komunikat po ostatnim cofnięciu – drugie Wstecz zamyka aplikację */
function ExitHint() {
  const show = useExitHint();
  if (!show) return null;
  return (
    <div className="toast exit-hint" role="status" aria-live="polite">
      <span>Cofnij jeszcze raz, aby wyjść</span>
    </div>
  );
}

function ProjectView({
  initial,
  prices,
  setPrice,
  catalogVersion,
  appBoardLen,
  setAppBoardLen,
  appProfileLen,
  setAppProfileLen,
  onOpenCatalog,
  onClose,
  onDelete,
  onSaveFile,
}: {
  initial: Project;
  catalogVersion: number;
  appBoardLen: BoardLengthPref;
  setAppBoardLen: (v: BoardLengthPref) => void;
  appProfileLen: AppProfileLengths;
  setAppProfileLen: (v: AppProfileLengths) => void;
  onOpenCatalog: () => void;
  prices: PriceBook;
  setPrice: (k: string, v: number | undefined) => void;
  onClose: () => void;
  onDelete: () => void;
  onSaveFile: (p: Project) => void;
}) {
  const { project, update, commit, undo, redo, canUndo, canRedo } = useHistory(initial, normalizeProject);
  const [startTab] = useState<Tab>(initial.walls.length + initial.ceilings.length + (initial.attics?.length ?? 0) ? 'list' : 'plan');
  const [tab, setTab] = useState<Tab>(() => {
    const r = loadResume();
    return r?.id === initial.id && r.tab ? r.tab : startTab;
  });
  useEffect(() => saveResume({ id: initial.id, tab }), [initial.id, tab]);
  // catalogVersion: przelicz po zmianie systemów własnych
  // długość płyt tego projektu – wyliczenia, rysunki i 3D biorą ją z modułu boardLength
  setProjectBoardLength(project.settings.boardLength);
  setProjectBoardLengths(project.settings.boardLengths);
  // długości profili tego projektu (rozkrój, łączniki wzdłużne na rysunkach i w 3D)
  setProjectProfileLengths(project.settings.profileLengths);
  useEffect(
    () => () => {
      setProjectBoardLength(undefined);
      setProjectBoardLengths(undefined);
      setProjectProfileLengths(undefined);
    },
    [],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const calc = useMemo(() => calculateProject(project), [project, catalogVersion]);

  // autozapis
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => saveProject(project), 300);
    return () => clearTimeout(t);
  }, [project]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const s = calc.stats;
  const wide = useMediaQuery('(min-width: 1024px)');
  const stages = stagesFor(wide);
  const stage = stageOf(tab);
  const views = stages.find((x) => x.id === stage)?.views;
  // ostatnio oglądany widok każdego etapu – powrót do etapu otwiera to, co było
  const [lastView, setLastView] = useState<Partial<Record<StageId, Tab>>>({});
  const go = (t: Tab) => {
    const st = stageOf(t);
    if (st) setLastView((prev) => ({ ...prev, [st]: t }));
    setTab(t);
  };
  const goStage = (id: StageId) => go(viewForStage(id, lastView));
  const beforeSettings = useRef<Tab>(startTab);
  const toggleSettings = () => {
    if (tab === 'settings') return setTab(beforeSettings.current);
    beforeSettings.current = tab;
    setTab('settings');
  };
  const activeTab = tab;
  const homeTab = startTab;

  // przycisk Wstecz: z innej zakładki wraca do startowej, a stamtąd do listy projektów
  // z wykończenia wraca do zakupów, z których się je otwiera
  useBack(true, () => {
    const parent = SUBVIEWS[activeTab];
    if (parent) return setTab(parent);
    return activeTab !== homeTab ? setTab(startTab) : onClose();
  });

  // pełny ekran tylko dla planera i widoku 3D; rejestrowany po Wstecz projektu, więc zamyka się pierwszy
  const imm = useImmersive();
  const canImmerse = activeTab === 'plan' || activeTab === '3d';
  const immersive = imm.on && canImmerse;
  const { on: immOn, exit: immExit } = imm;
  useEffect(() => {
    if (immOn && !canImmerse) immExit();
  }, [immOn, canImmerse, immExit]);
  const fullscreen = { on: immersive, toggle: imm.toggle, undo, redo, canUndo, canRedo };

  return (
    <div className={`project ${activeTab === 'plan' ? 'on-plan' : ''} ${immersive ? 'immersive' : ''} ${wide ? 'has-rail' : ''}`}>
      {wide && <StageRail stages={stages} active={stage} onSelect={goStage} settingsOn={tab === 'settings'} onSettings={toggleSettings} />}
      <header className="topbar">
        <button className="icon-btn back-btn" onClick={onClose} aria-label="Wszystkie projekty">
          <NavIcon d={BACK_ICON} />
        </button>
        <input
          className="title-input"
          value={project.name}
          onChange={(e) =>
            update((d) => {
              d.name = e.target.value;
              // nazwa wpisana ręcznie zostaje – nie zmienia się już razem z wymiarami
              d.autoName = false;
            })
          }
          aria-label="Nazwa projektu"
        />
        <div className="topbar-actions">
          <LaserButton />
          <button className="icon-btn" onClick={undo} disabled={!canUndo} aria-label="Cofnij">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button className="icon-btn redo-btn" onClick={redo} disabled={!canRedo} aria-label="Ponów">
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {!wide && (
            <button
              className={`icon-btn ${tab === 'settings' ? 'on' : ''}`}
              onClick={toggleSettings}
              aria-label="Ustawienia projektu"
              aria-pressed={tab === 'settings'}
            >
              <NavIcon d={SETTINGS_ICON} />
            </button>
          )}
        </div>
      </header>

      {SUBVIEWS[tab] ? (
        <div className="subview-head">
          <button className="btn subview-back" onClick={() => setTab(SUBVIEWS[tab]!)}>
            <NavIcon d={BACK_ICON} />
            Zakupy
          </button>
          <h2 className="view-title">Wykończenie</h2>
        </div>
      ) : views ? (
        views.length > 1 && <ViewSwitch views={views} active={tab} onSelect={go} />
      ) : null}

      {tab === 'list' && (
      <div className="stats">
        <div>
          <span>Ściany</span>
          <strong>{fmtNum(s.wallAreaM2, 1)} m²</strong>
          <small>{fmtNum(s.wallLengthM)} mb</small>
        </div>
        <div>
          <span>Sufity</span>
          <strong>{fmtNum(s.ceilingAreaM2, 1)} m²</strong>
          <small>{project.ceilings.length} szt.</small>
        </div>
        {s.atticAreaM2 > 0 ? (
          <div>
            <span>Poddasza</span>
            <strong>{fmtNum(s.atticAreaM2, 1)} m²</strong>
            <small>skosy i sufity</small>
          </div>
        ) : s.liningAreaM2 > 0 ? (
          <div>
            <span>Okładziny</span>
            <strong>{fmtNum(s.liningAreaM2, 1)} m²</strong>
            <small>na istniejących ścianach</small>
          </div>
        ) : (
          <div>
            <span>Otwory</span>
            <strong>{s.openings}</strong>
            <small>drzwi i okna</small>
          </div>
        )}
      </div>
      )}

      <div className="tab-body">
        {activeTab === 'plan' && (
          <PlanTab project={project} calc={calc} update={update} commit={commit} wide={wide} onShowList={() => go('list')} fullscreen={fullscreen} />
        )}
        {tab === '3d' && (
          <Suspense fallback={<p className="muted">Wczytywanie widoku 3D…</p>}>
            <View3D project={project} calc={calc} fullscreen={fullscreen} />
          </Suspense>
        )}
        {tab === 'list' && (
          <div className="split solo-list">
            <div className="side">
              <ShoppingList
                project={project}
                calc={calc}
                lines={calc.total}
                prices={prices}
                setPrice={setPrice}
                update={update}
                onOpenFinishing={() => setTab('joints')}
                onOpenElements={() => go('plan')}
              />
            </div>
          </div>
        )}
        {activeTab === 'joints' && <FinishingPanel project={project} calc={calc} update={update} />}
        {tab === 'drawings' && <DrawingsPanel project={project} calc={calc} />}
        {activeTab === 'settings' && (
          <ProjectSettings
            project={project}
            update={update}
            appBoardLen={appBoardLen}
            setAppBoardLen={setAppBoardLen}
            appProfileLen={appProfileLen}
            setAppProfileLen={setAppProfileLen}
            onOpenCatalog={onOpenCatalog}
            onSaveFile={() => onSaveFile(project)}
            onDelete={onDelete}
          />
        )}
      </div>

      {!wide && <StageBar stages={stages} active={stage} onSelect={goStage} />}
    </div>
  );
}

/** Ustawienia projektu i aplikacji jako lista wartości; naraz otwarty jeden wiersz */
function ProjectSettings(props: {
  project: Project;
  update: (fn: (d: Project) => void) => void;
  appBoardLen: BoardLengthPref;
  setAppBoardLen: (v: BoardLengthPref) => void;
  appProfileLen: AppProfileLengths;
  setAppProfileLen: (v: AppProfileLengths) => void;
  onOpenCatalog: () => void;
  onSaveFile: () => void;
  onDelete: () => void;
}) {
  const ctx = useOpenRow();
  return (
    <div className="settings-page">
      <ProjectSettingsGroup project={props.project} update={props.update} appBoardLen={props.appBoardLen} onSaveFile={props.onSaveFile} ctx={ctx} />
      <AppSettingsGroup
        appBoardLen={props.appBoardLen}
        setAppBoardLen={props.setAppBoardLen}
        appProfileLen={props.appProfileLen}
        setAppProfileLen={props.setAppProfileLen}
        onOpenCatalog={props.onOpenCatalog}
        ctx={ctx}
      />
      <DeleteProjectButton onDelete={props.onDelete} />
    </div>
  );
}

function useMediaQuery(q: string) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setMatch(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [q]);
  return match;
}

function useHash() {
  const [hash, setHash] = useState(() => (typeof location !== 'undefined' ? location.hash : ''));
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return hash;
}
