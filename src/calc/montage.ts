/**
 * Pomocnicze wyliczenia ekranu Montaż: osie słupków mierzone od końca profilu UW, opis pierwszej
 * płyty w rzędzie, obniżenie sufitu i kolejność prac dla każdego rodzaju zabudowy.
 */
import type { CeilingLevels } from './ceilingLevels';
import type { BoardFace, WallLayout } from './layout';

/**
 * Osie słupków (profili) w cm, mierzone od początku rusztu – końca profilu UW/UD przy lewym końcu
 * ściany. Tak mierzy się na budowie: od profilu przykręconego do posadzki, a nie od osi węzła,
 * więc nie ma wartości ujemnych ani większych od długości profilu.
 */
export function studAxesFromStart(l: WallLayout): number[] {
  const xs = l.studs.filter((s) => s.segments.length).map((s) => Math.max(0, Math.round((s.x - l.frameStart) * 100)));
  return [...new Set(xs)].sort((a, b) => a - b);
}

/** Szerokość pierwszej płyty od lewej krawędzi okładziny, cm (zaokrąglona) */
export function firstBoardWidthCm(face: BoardFace): number {
  const first = Math.min(...face.pieces.map((p) => p.x0));
  const col = face.pieces.filter((p) => Math.abs(p.x0 - first) < 1e-3);
  const w = col.length ? Math.max(...col.map((p) => p.x1 - p.x0)) : face.sheet.width;
  return Math.round(w * 100);
}

/**
 * Zdanie o tym, od czego zaczyna się układanie płyt na okładzinie ściany. Mówi o pełnym arkuszu
 * tylko wtedy, gdy pierwsza płyta naprawdę ma pełną szerokość.
 */
export function boardStartNote(face: BoardFace): string {
  const w = firstBoardWidthCm(face);
  const full = Math.round(face.sheet.width * 100);
  if (w >= full) return 'Zaczynasz od pełnego arkusza przy lewej krawędzi.';
  if (face.offset > 0) return `Pierwsza płyta od lewej ma ${w} cm szerokości – docięta, żeby styki mijały się z drugą stroną lub warstwą.`;
  return `Pierwsza płyta od lewej ma ${w} cm szerokości (docięta z arkusza ${full} cm).`;
}

/** Obniżenie sufitu: o ile spód płyt jest niżej niż strop, cm */
export function ceilingDropCm(levels: Pick<CeilingLevels, 'slab' | 'ceiling'>): number {
  return Math.round(levels.slab - levels.ceiling);
}

export type WorkKind =
  | 'stud'
  | 'cd-lining'
  | 'hat-lining'
  | 'glued'
  | 'point-fix'
  | 'panel'
  | 'ceiling-hung'
  | 'ceiling-direct'
  | 'ceiling-span'
  | 'ceiling-fix'
  | 'attic';

export interface WorkInput {
  kind: WorkKind;
  /** ściana z płytami po dwóch stronach */
  sides?: 1 | 2;
  /** w zabudowie jest wełna */
  wool?: boolean;
  /** ściana ma drzwi albo okna */
  openings?: boolean;
  /** folia paroizolacyjna */
  vapor?: boolean;
  /** sufit dwupoziomowy (profile główne i nośne) */
  twoLevel?: boolean;
}

/**
 * Kolejność prac prostym językiem – numerowana lista nad rysunkiem, dla kogoś, kto robi to
 * pierwszy raz. Kroki zgodne z instrukcjami montażu Rigips / Knauf / Norgips / Siniat.
 */
export function workSteps(x: WorkInput): string[] {
  const wool = x.wool ? 'Włóż wełnę i poprowadź instalacje (kable, rury).' : 'Poprowadź instalacje (kable, rury), jeśli są.';
  const vapor = x.vapor ? ['Rozłóż folię paroizolacyjną na ruszcie, zakłady sklej taśmą.'] : [];
  const tape = 'Zaszpachluj styki płyt z taśmą i łebki wkrętów.';
  switch (x.kind) {
    case 'stud':
      return [
        'Wyznacz linię ściany na posadzce i na suficie (sznurek albo laser), zaznacz drzwi i okna.',
        'Przykręć profile UW do posadzki i do sufitu, z taśmą uszczelniającą pod spodem.',
        `Wstaw słupki CW w miejscach z rysunku Konstrukcja – tnij je ok. 1 cm krócej niż wysokość pomieszczenia.${x.openings ? ' Przy drzwiach i oknach wzmocnione słupki i belka nad otworem.' : ''}`,
        x.sides === 1 ? 'Przykręć płyty według rysunku Układ płyt.' : 'Przykręć płyty z jednej strony według rysunku Układ płyt.',
        wool,
        ...(x.sides === 1 ? [] : ['Przykręć płyty z drugiej strony – styki przesunięte względem pierwszej strony.']),
        ...vapor,
        tape,
      ];
    case 'cd-lining':
      return [
        'Zaznacz na murze linie profili i wywierć otwory pod uchwyty ES (rysunek Konstrukcja).',
        'Przykręć profile UD 30 do posadzki, sufitu i ścian bocznych.',
        'Przykręć uchwyty ES do muru.',
        'Wsuń profile CD 60 w UD, wyrównaj je w jednej płaszczyźnie (łata, sznurek) i przykręć do uchwytów.',
        wool,
        ...vapor,
        'Przykręć płyty według rysunku Układ płyt.',
        tape,
      ];
    case 'hat-lining':
      return [
        'Zaznacz na murze linie profili kapeluszowych (rysunek Konstrukcja).',
        'Przykręć profile do muru kołkami przez półki, w dwóch rzędach na przemian.',
        wool,
        ...vapor,
        'Przykręć płyty według rysunku Układ płyt.',
        tape,
      ];
    case 'glued':
      return [
        'Oczyść mur z kurzu i luźnych resztek, chłonne podłoże zagruntuj.',
        'Przytnij płyty według rysunku Układ płyt (ok. 1 cm krócej niż wysokość).',
        'Nałóż placki kleju gipsowego na płytę – wzdłuż krawędzi i w środku.',
        'Przyłóż płytę do muru i wyrównaj łatą, pod spodem podkładki.',
        'Gdy klej wyschnie, zaszpachluj styki z taśmą.',
      ];
    case 'point-fix':
      return [
        'Zaznacz na murze siatkę łączników z rysunku Konstrukcja.',
        'Wkręć łączniki ATLAS i ustaw talerzyki w jednej płaszczyźnie (laser, łata).',
        'Przykręć płyty do talerzyków według rysunku Układ płyt.',
        tape,
      ];
    case 'panel':
      return [
        'Przykręć profile obwodowe do ścian (i do posadzki oraz stropu, jeśli są w systemie).',
        'Przykręć pierwszą warstwę płyt poziomo, każda płyta w jednym kawałku od ściany do ściany.',
        'Kolejne warstwy skręć z poprzednią – styki poziome przesunięte o pół płyty.',
        tape,
      ];
    case 'ceiling-hung':
      return [
        'Wyznacz poziom sufitu na wszystkich ścianach (laser) – wysokość pokoju po zabudowie masz na górze.',
        'Przykręć profile UD 30 do ścian na tym poziomie.',
        'Zaznacz na stropie miejsca wieszaków (rysunek Konstrukcja) i przykręć wieszaki.',
        x.twoLevel
          ? 'Zawieś profile główne, wypoziomuj je, potem przypnij do nich profile nośne CD 60.'
          : 'Zawieś profile CD 60 na wieszakach i wypoziomuj je.',
        wool,
        ...vapor,
        'Przykręć płyty w poprzek profili, styki krótszych krawędzi przesunięte (rysunek Układ płyt).',
        tape,
      ];
    case 'ceiling-direct':
      return [
        'Zaznacz na stropie linie profili (rysunek Konstrukcja).',
        'Przykręć profile UD 30 do ścian na wysokości sufitu.',
        'Przykręć uchwyty do stropu.',
        'Wsuń profile CD 60 w UD, wypoziomuj i przykręć do uchwytów.',
        wool,
        ...vapor,
        'Przykręć płyty w poprzek profili (rysunek Układ płyt).',
        tape,
      ];
    case 'ceiling-span':
      return [
        'Wyznacz poziom sufitu na ścianach i przykręć do nich profile obwodowe.',
        'Wstaw profile oparte na ścianach w rozstawie z rysunku Konstrukcja.',
        wool,
        ...vapor,
        'Przykręć płyty w poprzek profili (rysunek Układ płyt).',
        tape,
      ];
    case 'ceiling-fix':
      return [
        'Zaznacz na stropie siatkę łączników z rysunku Konstrukcja.',
        'Wkręć łączniki ATLAS i ustaw talerzyki na jednym poziomie (laser).',
        'Przykręć płyty do talerzyków (rysunek Układ płyt).',
        tape,
      ];
    case 'attic':
      return [
        ...(x.wool ? ['Włóż wełnę między krokwie.'] : []),
        'Przykręć uchwyty albo wieszaki do krokwi (i jętek) w miejscach z rysunku Konstrukcja.',
        'Przykręć profile UD do ścian szczytowych i kolankowych, zawieś profile CD i wyrównaj je w jednej płaszczyźnie.',
        ...vapor,
        'Przykręć płyty: najpierw sufit, potem skosy, na końcu ścianki kolankowe (rysunek Układ płyt).',
        tape,
      ];
  }
}
