/**
 * Lista zakupów w prostych słowach: po co jest każda pozycja, czego aplikacja nie liczy,
 * uwagi z wyliczeń zebrane w jednym miejscu i nagłówek listy do wysłania.
 */
import { boardById, ceilingSystemById, wallSystemById } from '../catalog/rigips';
import { isNewWall, nodeMap, polygonArea, wallLength } from '../geometry/geometry';
import type { Project } from '../model/types';
import { unitLabel, type MaterialLine, type ProjectCalc } from './materials';

/** Opisy „po co” wg początku identyfikatora produktu – pierwszy pasujący wygrywa */
const PURPOSES: [RegExp, string][] = [
  [/^CW/, 'słupki pionowe ściany'],
  [/^UW/, 'na podłogę i sufit, w nie wchodzą słupki'],
  [/^UA/, 'grube słupki przy drzwiach'],
  [/^KAT_SZYB/, 'ściana szybu'],
  [/^(KATUA|KATOWNIK_UA)/, 'mocuje profil UA do podłogi i stropu'],
  [/^SRUBA_M8/, 'skręca profil UA z kątownikiem'],
  [/^(LS\d|PHONI_SL)/, 'łączy dwa rzędy słupków'],
  [/^PWA/, 'mocuje słupki do ściany bez przenoszenia dźwięków'],
  [/^CD60/, 'ruszt, do niego przykręca się płyty'],
  [/^UD30/, 'przy ścianach, na obwodzie rusztu'],
  [/^KAPELUSZ/, 'ruszt przykręcany do ściany lub stropu'],
  [/^[CU]_RIGISTIL/, 'ruszt sufitu'],
  [/^LATA/, 'ruszt z drewna'],
  [/^MFC/, 'ruszt sufitu'],
  [/^ZAWLECZKA/, 'zabezpiecza wieszak przed rozsunięciem'],
  [/^(WIESZAK|UCHWYT)/, 'podwiesza ruszt do stropu lub krokwi'],
  [/^LACZNIK_(KRZ|JEDNO|UA_CD)/, 'łączy profile na krzyż'],
  [/^LACZNIK_(WZDL|GL3)/, 'przedłuża profile na długość'],
  [/^WKRET_DREWNO/, 'przykręca ruszt do krokwi'],
  [/^WKRET_FLAT/, 'łączy profile ze sobą'],
  [/^KOTWA/, 'mocuje wieszaki do stropu'],
  [/^KOLEK/, 'mocuje profile do betonu i cegły'],
  [/^LN9/, 'pchełki – łączą profile ze sobą'],
  [/^(TN|TD|AQ|HABITO|HARTFIX|RIGIDUR|RIDURIT)\d/, 'przykręca płyty do profili'],
  [/^ATLAS_(3G|PLUS)/, 'trzyma płyty w odstępie od ściany'],
  [/^ATLAS_GTA/, 'wygładza zaszpachlowane spoiny'],
  [/^TASMA_USZ/, 'pod profile przy murze i podłodze – wycisza'],
  [/^TASMA_ROZDZ/, 'styk ze ścianą i sufitem, żeby nie pękało'],
  [/^(TASMA_NAR|TASMA_COMFORT|NOCOAT|TUFF_(UNO|ORIGINAL|MEDIUM))/, 'chroni narożniki przed obiciem i pęknięciem'],
  [/^NAROZNIK_WEWN/, 'kąty wewnętrzne, żeby nie pękały'],
  [/^NAROZNIK/, 'chroni narożniki przed obiciem'],
  [/^(TASMA_(SPOIN|KURT|NIDA|NORGIPS|TUFF|AQ))/, 'w masę na spoiny, żeby nie pękały'],
  [/^MASA_WYK/, 'druga, wygładzająca warstwa na spoinach'],
  [/^(MASA|ATLAS_STONER)/, 'szpachlowanie spoin i wkrętów'],
  [/^AKRYL/, 'uszczelnia styk płyt z murem i stropem'],
  [/^KLEJ/, 'przykleja płyty do muru'],
  [/^WELNA/, 'do środka ściany lub sufitu – cisza i ciepło'],
  [/^FOLIA_PAROIZ/, 'pod płyty, chroni przed wilgocią'],
  [/^TASMA_(PAROIZ|DWUSTR)/, 'klei i łączy folię'],
  [/^KOLNIERZ_PARO/, 'uszczelnia folię wokół okna dachowego'],
  [/^TASMA_OLOW/, 'osłona RTG na spoinach płyt z ołowiem'],
];

/** Krótko, po co jest pozycja listy zakupów (dla kogoś, kto stawia ścianę pierwszy raz) */
export function itemPurpose(l: Pick<MaterialLine, 'pid' | 'group'>): string | undefined {
  if (l.group === 'Płyty') return 'obłożenie ściany lub sufitu';
  if (!l.pid) return undefined;
  return PURPOSES.find(([re]) => re.test(l.pid!))?.[1];
}

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ','));

/**
 * Druga linia wiersza listy: po co + najważniejsza liczba (ile potrzeba, ile w opakowaniu, zapas płyt).
 * Długi opis z wyliczeń zostaje w szczegółach.
 */
export function itemSubline(l: MaterialLine): string {
  const parts: string[] = [];
  const purpose = itemPurpose(l);
  if (purpose) parts.push(purpose);
  if (l.spare) parts.push(`${num(l.qty - l.spare)} + ${num(l.spare)} na zapas`);
  if (l.packs) {
    const need = `potrzeba ${num(l.qty)} ${unitLabel(l.qty, l.unit)}`;
    parts.push(l.packSize ? `${need}, w opak. ${num(l.packSize)} ${unitLabel(l.packSize, l.unit)}` : need);
  }
  return parts.join(' · ');
}

/** Nazwa w wierszu bez długości profilu – długość idzie do osobnej etykiety */
export function itemTitle(l: MaterialLine): { title: string; length?: string } {
  const m = /^(.*), dł\. ([\d,]+ m)$/.exec(l.name);
  return m ? { title: m[1], length: m[2] } : { title: l.name };
}

/** Czego lista nie liczy – pokazane na dole listy, żeby nikt nie wrócił ze sklepu bez połowy rzeczy */
export const NOT_COUNTED: { title: string; items: string[] }[] = [
  { title: 'Wykończenie ścian', items: ['gładź (Q2–Q4) i papier ścierny', 'grunt pod farbę', 'farba'] },
  { title: 'Drzwi i instalacje', items: ['ościeżnice i drzwi', 'puszki do gniazdek w płytach g-k', 'klapy rewizyjne'] },
  {
    title: 'Narzędzia',
    items: ['wkrętarka z ogranicznikiem głębokości', 'nożyce do blachy', 'nóż do płyt i strug do krawędzi', 'poziomica lub laser', 'wiertarka udarowa', 'pace i kielnia do masy'],
  },
];

export interface ProjectWarning {
  /** Gdzie jest problem, np. „Ściana 2” */
  where: string;
  text: string;
}

/** Wszystkie uwagi z wyliczeń w jednym miejscu (na górze listy zakupów); bez powtórzeń */
export function projectWarnings(p: Project, calc: ProjectCalc): ProjectWarning[] {
  const out: ProjectWarning[] = [];
  const seen = new Set<string>();
  const push = (where: string, items: string[] | undefined) => {
    for (const text of items ?? []) {
      const k = `${where}|${text}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ where, text });
    }
  };
  let fresh = 0;
  let old = 0;
  for (const w of p.walls) {
    if (isNewWall(w)) {
      fresh++;
      push(`Ściana ${fresh}`, calc.walls.get(w.id)?.info.warnings);
    } else {
      old++;
      for (const l of w.linings ?? []) push(`Okładzina muru ${old}`, calc.linings.get(`${w.id}:${l.side}`)?.info.warnings);
    }
  }
  p.ceilings.forEach((c, i) => push(`Sufit ${i + 1}`, calc.ceilings.get(c.id)?.warnings));
  (p.attics ?? []).forEach((a, i) => push(`Poddasze ${i + 1}`, calc.attics.get(a.id)?.warnings));
  for (const j of calc.joints) push('Połączenia', j.warnings);
  return out;
}

const m = (v: number, d = 2) => v.toFixed(d).replace(/\.?0+$/, '').replace('.', ',');

/** Linie na górze wysłanej listy: co budujemy (do 4 elementów osobno, potem podsumowanie) */
export function shareHeader(p: Project): string[] {
  const nodes = nodeMap(p);
  const rows: string[] = [];
  const fresh = p.walls.filter(isNewWall);
  const linings = p.walls.filter((w) => !isNewWall(w)).flatMap((w) => (w.linings ?? []).map((l) => ({ w, l })));
  const attics = p.attics ?? [];
  const count = fresh.length + linings.length + p.ceilings.length + attics.length;
  if (count > 4) {
    const parts = [
      fresh.length && `ściany: ${fresh.length}`,
      linings.length && `okładziny murów: ${linings.length}`,
      p.ceilings.length && `sufity: ${p.ceilings.length}`,
      attics.length && `poddasza: ${attics.length}`,
    ].filter(Boolean);
    return [parts.join(', ')];
  }
  fresh.forEach((w, i) => {
    const L = nodes.has(w.a) && nodes.has(w.b) ? wallLength(p, w, nodes) / 100 : 0;
    rows.push(`Ściana ${i + 1}: ${m(L)} × ${m(w.height / 100)} m, ${wallSystemById(w.systemId).name}, płyta ${boardById(w.boardId).short}`);
  });
  linings.forEach(({ w, l }, i) => {
    const L = nodes.has(w.a) && nodes.has(w.b) ? wallLength(p, w, nodes) / 100 : 0;
    rows.push(`Okładzina muru ${i + 1}: ${m(L)} × ${m(w.height / 100)} m, ${wallSystemById(l.systemId).name}`);
  });
  p.ceilings.forEach((c, i) =>
    rows.push(`Sufit ${i + 1}: ${m(polygonArea(c.points) / 10000, 1)} m², ${ceilingSystemById(c.systemId).name}, płyta ${boardById(c.boardId).short}`),
  );
  attics.forEach((a, i) => rows.push(`Poddasze ${i + 1}: ${ceilingSystemById(a.systemId).name}`));
  return rows;
}

/** Dlaczego lista zakupów jest pusta – podpowiedź dla kogoś, kto narysował tylko mury */
export function emptyListHint(p: Project): string {
  const onlyMasonry =
    p.walls.length > 0 &&
    p.walls.every((w) => !isNewWall(w) && !(w.linings ?? []).length) &&
    !p.ceilings.length &&
    !(p.attics ?? []).length;
  return onlyMasonry
    ? 'Narysowane ściany to mur, który już stoi. Dodaj ścianę z płyt albo okładzinę.'
    : 'Dodaj ścianę lub sufit, a materiały policzą się automatycznie.';
}
