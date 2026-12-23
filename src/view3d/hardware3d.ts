// Kształty osprzętu rusztu w widoku 3D: wieszaki, uchwyty, łączniki, kątowniki – czysta geometria bez three.js.
// Jeden uproszczony kształt na rodzaj elementu, wspólny dla wszystkich producentów (Rigips, Knauf, Norgips,
// Siniat): elementy różnią się u nich detalami wytłoczeń i otworów, a nie zasadą działania.
//
// Układ lokalny elementu (metry): początek w środku otwartej strony profilu CD 60×27 (tam, gdzie są ranty),
//  x – wzdłuż profilu, y – od profilu do podłoża (strop, mur, krokiew), z – w poprzek profilu.
// Profil zajmuje więc y ∈ [−27 mm, 0], z ∈ [−30 mm, 30 mm].

/** Rodzaj elementu osprzętu */
export type HardwareKind =
  /** wieszak noniuszowy: strzemię na CD, część dolna i górna z zawleczką, stopka przy stropie */
  | 'nonius'
  /** uchwyt bezpośredni ES / elastyczny: blacha na podłożu i dwa ramiona przy półkach CD */
  | 'es'
  /** wieszak do poddaszy: blacha przykręcona do boku krokwi, u dołu zatrzask na CD */
  | 'attic'
  /** zawiesie z kątownika (sufity MF) */
  | 'angle'
  /** łącznik krzyżowy dwupoziomowy: strzemię na profilu nośnym, cztery zaczepy w profilu montażowym */
  | 'cross'
  /** łącznik krzyżowy jednopoziomowy (jedna z dwóch części na skrzyżowanie); oś z – w stronę profilu montażowego */
  | 'level'
  /** łącznik wzdłużny: wkładka w kształcie U w środku dwóch profili CD */
  | 'splice'
  /** kątownik UA: stopa na posadzce / stropie i ramię przy środniku słupka; y – w głąb słupka */
  | 'uaAngle';

export interface HwBox {
  /** Środek */
  c: [number, number, number];
  /** Wymiary wzdłuż x, y, z */
  s: [number, number, number];
}

export interface HwCyl {
  c: [number, number, number];
  axis: 'x' | 'y' | 'z';
  r: number;
  len: number;
}

export interface HardwareShape {
  boxes: HwBox[];
  cyls: HwCyl[];
}

const CD_W = 0.06;
const CD_H = 0.027;
/** Grubość blachy osprzętu w 3D (rzeczywiste ok. 1 mm; rysunkowo 1,5 mm, żeby była widoczna z daleka) */
const T = 0.0015;
/** Szerokość strzemienia obejmującego CD */
const SADDLE = CD_W + 2 * T + 0.001;
const SIDE_Z = CD_W / 2 + T / 2 + 0.0005;

const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): HwBox => ({ c: [cx, cy, cz], s: [sx, sy, sz] });
/** Blacha od y0 do y1 */
const span = (cx: number, y0: number, y1: number, cz: number, sx: number, sz: number): HwBox => box(cx, (y0 + y1) / 2, cz, sx, Math.max(0.001, y1 - y0), sz);

/**
 * Bryły elementu. `len` – odległość od otwartej strony profilu do podłoża (długość wieszaka, wysięg uchwytu);
 * dla łączników bez znaczenia. `detail = false` (jakość niska) pomija wkręty, zawleczki i łby kotew.
 */
export function hardwareShape(kind: HardwareKind, len: number, detail = true): HardwareShape {
  const boxes: HwBox[] = [];
  const cyls: HwCyl[] = [];
  const L = Math.max(0.004, len);
  switch (kind) {
    case 'nonius': {
      // strzemię na profilu
      boxes.push(box(0, T / 2, 0, 0.03, T, SADDLE));
      for (const sgn of [-1, 1]) boxes.push(span(0, -CD_H + 0.003, T, sgn * SIDE_Z, 0.03, T));
      // część dolna i górna zachodzą na siebie (regulacja wysokości); przy małym zwieszeniu jedna blacha
      const overlap = L > 0.08 ? Math.min(0.06, L * 0.3) : L;
      const lower = L > 0.08 ? L / 2 + overlap / 2 : L;
      boxes.push(span(0, 0, lower, 0, 0.022, T));
      if (L > 0.08) boxes.push(span(0, L - lower, L, T, 0.026, T));
      // stopka przy stropie z kotwą
      boxes.push(box(0, L - T / 2, T + 0.012, 0.026, T, 0.026));
      if (detail) {
        cyls.push({ c: [0, L - T - 0.002, T + 0.014], axis: 'y', r: 0.005, len: 0.004 });
        // zawleczki w zakładzie obu części
        if (L > 0.08) for (const k of [-1, 1]) cyls.push({ c: [0, L / 2 + (k * overlap) / 4, T / 2], axis: 'z', r: 0.0018, len: 0.012 });
      }
      break;
    }
    case 'es': {
      // blacha na podłożu, ramiona w dół przy półkach profilu (niewykorzystany koniec ramion odgina się)
      boxes.push(box(0, L - T / 2, 0, 0.03, T, SADDLE));
      for (const sgn of [-1, 1]) boxes.push(span(0, -CD_H + 0.005, L, sgn * SIDE_Z, 0.03, T));
      if (detail) {
        cyls.push({ c: [0, L - T - 0.002, 0], axis: 'y', r: 0.005, len: 0.004 });
        // wkręty „pchełki” przez ramiona w półki CD
        for (const sgn of [-1, 1]) cyls.push({ c: [0, -CD_H / 2, sgn * (SIDE_Z + 0.002)], axis: 'z', r: 0.002, len: 0.005 });
      }
      break;
    }
    case 'attic': {
      // zatrzask na profilu
      boxes.push(box(0, T / 2, 0, 0.03, T, SADDLE));
      for (const sgn of [-1, 1]) boxes.push(span(0, -0.012, T, sgn * SIDE_Z, 0.03, T));
      // blacha przy boku krokwi (w płaszczyźnie y–z)
      boxes.push(span(0, 0, L, 0, T, 0.045));
      if (detail && L > 0.05) for (const y of [L - 0.012, L - 0.03]) cyls.push({ c: [T, y, 0], axis: 'x', r: 0.003, len: 0.004 });
      break;
    }
    case 'angle': {
      // kątownik 25×25: jedno ramię przy boku profilu, stopka przy stropie
      boxes.push(span(0, -CD_H + 0.005, L, SIDE_Z, 0.025, T));
      boxes.push(span(0.0125, -CD_H + 0.005, L, SIDE_Z + 0.0125, T, 0.025));
      if (detail) cyls.push({ c: [0, -CD_H / 2, SIDE_Z + 0.002], axis: 'z', r: 0.002, len: 0.005 });
      break;
    }
    case 'cross': {
      // strzemię na profilu nośnym
      boxes.push(box(0, T / 2, 0, 0.058, T, SADDLE));
      for (const sgn of [-1, 1]) {
        boxes.push(span(0, -CD_H, T, sgn * SIDE_Z, 0.058, T));
        // zaczepy wchodzące pod ranty profilu montażowego (biegnie niżej, w poprzek)
        for (const sx of [-1, 1]) boxes.push(span(sx * 0.0255, -CD_H - 0.012, -CD_H, sgn * SIDE_Z, 0.007, T));
      }
      break;
    }
    case 'level': {
      // blacha: zaczep na profilu nośnym i język na końcu profilu montażowego
      boxes.push(box(0, T / 2, 0.0375, 0.056, T, 0.105));
      // zaczep w rancie profilu nośnego
      boxes.push(span(0, -0.01, T, -0.014, 0.05, T));
      // boki przy półkach profilu montażowego
      for (const sgn of [-1, 1]) boxes.push(box(sgn * SIDE_Z, -0.01, 0.062, T, 0.022, 0.05));
      if (detail) for (const sgn of [-1, 1]) cyls.push({ c: [sgn * (SIDE_Z + 0.002), -0.012, 0.062], axis: 'x', r: 0.002, len: 0.005 });
      break;
    }
    case 'splice': {
      // wkładka U w środku profili: dno przy środniku, boki przy półkach
      const inner = CD_W - 0.006;
      boxes.push(box(0, -CD_H + 0.003, 0, 0.1, T, inner));
      for (const sgn of [-1, 1]) boxes.push(span(0, -CD_H + 0.003, -0.007, sgn * (inner / 2), 0.1, T));
      break;
    }
    case 'uaAngle': {
      // kątownik z blachy 2 mm: stopa na podłożu, ramię przy środniku słupka (po stronie −x)
      const t = 0.002;
      boxes.push(box(0, t / 2, 0, 0.044, t, 0.04));
      boxes.push(span(-0.021, 0, 0.1, 0, t, 0.04));
      if (detail) {
        cyls.push({ c: [0.006, t + 0.002, 0], axis: 'y', r: 0.006, len: 0.004 });
        for (const y of [0.035, 0.075]) cyls.push({ c: [-0.021 + t, y, 0], axis: 'x', r: 0.005, len: 0.004 });
      }
      break;
    }
  }
  return { boxes, cyls };
}

/** Zakres brył elementu w układzie lokalnym: [min, max] */
export function hardwareExtent(shape: HardwareShape): [[number, number, number], [number, number, number]] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const grow = (c: number[], h: number[]) => {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], c[i] - h[i]);
      max[i] = Math.max(max[i], c[i] + h[i]);
    }
  };
  for (const b of shape.boxes) grow(b.c, [b.s[0] / 2, b.s[1] / 2, b.s[2] / 2]);
  for (const c of shape.cyls) {
    const i = c.axis === 'x' ? 0 : c.axis === 'y' ? 1 : 2;
    const h = [c.r, c.r, c.r];
    h[i] = c.len / 2;
    grow(c.c, h);
  }
  return [min, max];
}
