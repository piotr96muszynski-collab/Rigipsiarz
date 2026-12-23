import { describe, expect, it } from 'vitest';
import { atticRequirement } from './atticMaterials';
import { allCeilingSystems } from '../catalog/rigips';
import { createAttic, createLining } from '../model/factory';
import { atticRoof, cutDirTS, faceCdLines, faceContains, faceOutlines, hasRoofCorners, mitredLength, planToFace, polyArea, sideTowardFace, type RoofFace, type TS } from './atticRoof';
import { ATTIC_CORNER_GAP, ATTIC_EDGE_INSERT, ATTIC_EDGE_W, atticGrid } from './attic';

const base = { width: 800, length: 1000, kneeLeft: 100, kneeRight: 100, pitch: 45, collarHeight: undefined };
const total = (r: ReturnType<typeof atticRoof>) => r.faces.reduce((s, f) => s + f.areaM2, 0);

describe('atticRoof – dach kopertowy', () => {
  const a = createAttic({ ...base, ends: ['hip', 'hip'] });
  const r = atticRoof(a);
  it('ma 4 połacie i 4 narożniki o długości z geometrii', () => {
    expect(hasRoofCorners(a)).toBe(true);
    expect(r.faces.map((f) => f.key).sort()).toEqual(['hip0', 'hip1', 'left', 'right']);
    const hips = r.lines.filter((l) => l.kind === 'hip');
    expect(hips).toHaveLength(4);
    // rzut 400·√2, wzniesienie 400
    for (const h of hips) expect(h.len).toBeCloseTo(Math.hypot(400 * Math.SQRT2, 400), 0);
  });
  it('pole = rzut / cos(kąt)', () => {
    expect(total(r)).toBeCloseTo(80 / Math.cos(Math.PI / 4), 1);
  });
  it('profile na połaci narożnej są skrócone, końce dochodzą do narożników', () => {
    const f = r.faces.find((x) => x.key === 'hip0')!;
    const lines = faceCdLines(f, 50, 10, 100, false);
    expect(lines.length).toBeGreaterThan(5);
    const top = lines[lines.length - 1];
    expect(top.t1 - top.t0).toBeLessThan(lines[0].t1 - lines[0].t0);
    expect(lines[0].end0).toBe('hip');
    expect(lines[0].end1).toBe('hip');
    // wieszaki tylko na krokwiach kulawych w zakresie odcinka
    for (const l of lines) for (const x of l.fix) expect(x > l.t0 && x < l.t1).toBe(true);
  });
});

describe('atticRoof – dobudówka z koszami (dach L)', () => {
  const a = createAttic({ ...base, wings: [{ id: 'w', side: 'left', at: 500, width: 600, length: 400, end: 'gable' }] });
  const r = atticRoof(a);
  it('dwa kosze od narożników ściany okapowej do kalenicy dobudówki', () => {
    const v = r.lines.filter((l) => l.kind === 'valley');
    expect(v).toHaveLength(2);
    for (const l of v) expect(l.len).toBeCloseTo(Math.hypot(300 * Math.SQRT2, 300), 0);
    expect(r.lines.filter((l) => l.kind === 'hip')).toHaveLength(0);
  });
  it('pole całości = (rzut główny + dobudówka) / cos', () => {
    expect(total(r)).toBeCloseTo((80 + 24) / Math.cos(Math.PI / 4), 1);
  });
  it('dobudówka z połacią narożną i sufitem pod jętkami', () => {
    const b = createAttic({ ...base, collarHeight: 300, ends: ['hip', 'gable'], wings: [{ id: 'w', side: 'right', at: 500, width: 600, length: 400, end: 'hip' }] });
    const rb = atticRoof(b);
    expect(rb.lines.filter((l) => l.kind === 'valley')).toHaveLength(2);
    expect(rb.lines.filter((l) => l.kind === 'hip').length).toBeGreaterThanOrEqual(4);
    expect(rb.faces.some((f) => f.kind === 'collar')).toBe(true);
    // sufit nie zmienia rzutu
    expect(rb.faces.reduce((s, f) => s + f.areaM2 * f.cos, 0)).toBeCloseTo(80 + 24, 1);
  });
});

describe('zestawienie poddasza z narożnikami i koszami', () => {
  it('dach kopertowy: płyty po polu połaci, profile krótsze niż w prostokącie, taśma na narożnikach', () => {
    const rect = atticRequirement(createAttic({ ...base }));
    const hip = atticRequirement(createAttic({ ...base, ends: ['hip', 'hip'] }));
    expect(hip.grid.roof).toBeDefined();
    expect(hip.areaM2).toBeCloseTo(80 / Math.cos(Math.PI / 4), 1);
    expect(hip.areaM2).toBeCloseTo(rect.areaM2, 0);
    const sum = (r: typeof rect) => (r.req.pieces.CD60 ?? []).reduce((s, x) => s + x, 0);
    // profile na połaciach narożnych są krótsze, ale dochodzą profile wzdłuż 4 narożników (po 2)
    const hipLen = Math.hypot(400 * Math.SQRT2, 400) / 100;
    expect(sum(hip)).toBeGreaterThan(8 * hipLen);
    // kąt wewnętrzny nietypowy domyślnie No-Coat: 4 narożniki
    expect(hip.req.meters.NOCOAT).toBeCloseTo(4 * hipLen, 1);
    // przy połaciach narożnych nie ma ścian szczytowych – UD tylko na ściankach kolankowych
    expect(hip.perimeterM).toBeCloseTo(2 * (10 + 8), 0);
    expect(hip.hangers).toBeGreaterThan(0);
  });
  it('dach L: kosze wykończone jak krawędź zewnętrzna pod kątem', () => {
    const r = atticRequirement(createAttic({ ...base, wings: [{ id: 'w', side: 'left', at: 500, width: 600, length: 400, end: 'gable' }] }));
    const v = Math.hypot(300 * Math.SQRT2, 300) / 100;
    expect(r.req.meters.NOCOAT).toBeCloseTo(2 * v, 1);
    expect(r.areaM2).toBeCloseTo(104 / Math.cos(Math.PI / 4), 1);
    expect(r.assumptions.some((x) => x.includes('kosz'))).toBe(true);
  });
});

describe('wykończenie poddasza wg producenta systemu', () => {
  it('poddasze Knauf: taśma narożnikowa Knauf na narożnikach dachu, nie Rigips No-Coat', () => {
    const sys = allCeilingSystems().find((s) => s.attic && s.maker === 'knauf')!;
    const r = atticRequirement(createAttic({ ...base, systemId: sys.id, ends: ['hip', 'hip'] }));
    expect(r.req.meters.TASMA_NAR_KNAUF).toBeGreaterThan(0);
    expect(r.req.meters.NOCOAT).toBeUndefined();
  });
});

describe('ruszt krzyżowy przy narożnikach i koszach', () => {
  const sys = allCeilingSystems().find((s) => s.atticFrame?.carrier?.cross)!;
  const carrier = sys.atticFrame!.carrier!;
  const wing = { id: 'w', side: 'left' as const, at: 500, width: 600, length: 400, end: 'gable' as const };
  const r = atticRequirement(createAttic({ ...base, ends: ['hip', 'gable'], wings: [wing], systemId: sys.id, woolUnder: 0 }), sys);
  const roof = r.grid.roof!;
  it('liczy dach z koszami zamiast ostrzeżenia', () => {
    expect(roof).toBeDefined();
    expect(r.warnings.some((w) => w.startsWith('Narożniki dachu i kosze nie są liczone'))).toBe(false);
    expect(r.assumptions.some((x) => x.startsWith('Ruszt krzyżowy przy narożnikach'))).toBe(true);
  });
  it('profil nośny pod każdą krokwią kulawą, skrócony do narożnika / kosza', () => {
    const hip = roof.faces.find((g) => g.face.key === 'hip0')!;
    expect(hip.carriers!.length).toBe(hip.face.rafters.length);
    const lens = hip.carriers!.map((c) => c.s1 - c.s0);
    // krokiew środkowa w osi kalenicy najdłuższa, skrajne krótsze
    expect(Math.max(...lens)).toBeGreaterThan(lens[0] + 50);
    for (const c of hip.carriers!) {
      expect(c.fix.length).toBeGreaterThanOrEqual(1);
      for (const x of c.fix) expect(x >= c.s0 - 0.1 && x <= c.s1 + 0.1).toBe(true);
    }
  });
  it('ilości: nośne, wieszaki tylko na nośnych, łącznik na skrzyżowaniach i końcach', () => {
    const carriers = roof.faces.flatMap((g) => g.carriers ?? []);
    const lines = roof.lineProfiles;
    // długości cięcia: końce przy narożniku / koszu pod kątem
    const cdM = roof.faces.flatMap((g) => g.cd).reduce((s, l) => s + mitredLength(l.t1 - l.t0, roof.profileW, l.cut0, l.cut1), 0) / 100;
    const same = carrier.product === r.grid.profile;
    const carrierM = carriers.reduce((s, c) => s + mitredLength(c.s1 - c.s0, roof.carrierW, c.cut0, c.cut1), 0) / 100 + lines.reduce((s, l) => s + l.len, 0) / 100 + (same ? cdM : 0);
    const got = (r.req.pieces[carrier.product] ?? []).reduce((s, x) => s + x, 0);
    expect(got).toBeCloseTo(carrierM, 1);
    const hangers = carriers.reduce((s, c) => s + c.fix.length, 0) + lines.reduce((s, l) => s + l.fix.length, 0);
    expect(r.hangers).toBe(hangers);
    const cd = roof.faces.flatMap((g) => g.cd);
    const crossings = cd.reduce((s, l) => s + l.fix.length + [l.end0, l.end1].filter((k) => k === 'hip' || k === 'valley').length, 0);
    expect(r.req.counts[carrier.cross!]).toBe(crossings);
    // profile pod płyty krzyżują się z każdą krokwią w swoim zakresie
    for (const g of roof.faces) for (const l of g.cd) expect(l.fix.length).toBe(g.face.rafters.filter((t) => t > l.t0 + 1 && t < l.t1 - 1).length);
  });
});

describe('więźba widoczna przy narożnikach i koszach', () => {
  const sys = allCeilingSystems().find((s) => s.atticFrame?.mount === 'between')!;
  const a = createAttic({ ...base, ends: ['hip', 'hip'], systemId: sys.id, woolUnder: 0, woolBetween: 0 });
  const r = atticRequirement(a, sys);
  const roof = r.grid.roof!;
  it('płyty tylko w polach między krokwiami', () => {
    expect(roof).toBeDefined();
    expect(r.warnings.some((w) => w.startsWith('Narożniki dachu i kosze nie są liczone'))).toBe(false);
    const face = roof.faces.reduce((s, g) => s + g.face.areaM2, 0);
    expect(r.areaM2).toBeLessThan(face * (1 - (a.rafterWidth - 1) / a.rafterSpacing));
    expect(r.areaM2).toBeGreaterThan(face * 0.75);
    for (const g of roof.faces) expect(g.boardPieces!.length).toBeGreaterThanOrEqual(g.face.rafters.length);
  });
  it('poprzeczki w polach bez mocowań pośrednich, elementy wzdłuż obu boków krokwi', () => {
    for (const g of roof.faces) {
      expect(g.sides!.length).toBe(2 * g.face.rafters.length);
      for (const l of g.cd) {
        expect(l.fix).toEqual([]);
        // żadna poprzeczka nie przechodzi przez krokiew
        for (const t of g.face.rafters) expect(l.t1 <= t - a.rafterWidth / 2 + 0.5 || l.t0 >= t + a.rafterWidth / 2 - 0.5).toBe(true);
      }
    }
    expect(roof.lineProfiles.every((l) => l.fix.length === 0)).toBe(true);
    expect(r.hangers).toBe(0);
  });
});

describe('okładziny ścian poddasza z narożnikami i koszami', () => {
  it('kolankowe przerwane dobudówką, szczyt tylko przy końcu bez połaci narożnej', () => {
    const a = createAttic({
      ...base,
      ends: ['hip', 'gable'],
      kneeLining: createLining(1, 'O-CD-1'),
      gableLining: createLining(1, 'O-CD-1'),
      wings: [{ id: 'w', side: 'left', at: 500, width: 600, length: 400, end: 'gable' }],
    });
    const r = atticRequirement(a);
    const gables = r.walls.filter((w) => w.face.id === 'gable');
    // szczyt główny przy 2. końcu + szczyt dobudówki
    expect(gables).toHaveLength(2);
    const knees = r.walls.filter((w) => w.face.id !== 'gable');
    // lewa: 2 odcinki obok dobudówki, prawa: cała, połać narożna: 1, dobudówka: 2 boki
    expect(knees.length).toBe(6);
    expect(r.wallAreaM2).toBeGreaterThan(0);
  });
});

// układ ze zgłoszenia: 10×8 m, narożnik przy 1. szczycie, dobudówka 4,8 m z koszami, sufit pod jętkami na 4 m
describe('dach kopertowy z dobudówką (T) i sufitem pod jętkami', () => {
  const a = createAttic({ ...base, pitch: 40, collarHeight: 400, ends: ['hip', 'gable'], wings: [{ id: 'w', side: 'left', at: 500, width: 480, length: 300, end: 'gable' }] });
  const r = atticRoof(a);
  it('długości narożników i koszy jak na rzucie (587,9 / 394,6 / 394,7)', () => {
    expect(r.lines.filter((l) => l.kind === 'hip').map((l) => l.len.toFixed(1))).toEqual(['587.9', '587.9']);
    expect(r.lines.filter((l) => l.kind === 'valley').map((l) => l.len.toFixed(1))).toEqual(['394.6', '394.7']);
  });
  it('obrys połaci w całości: bez wewnętrznych styków kawałków, pole jak suma kawałków', () => {
    for (const f of r.faces) {
      const loops = faceOutlines(f);
      const sum = f.pieces.reduce((s, pc) => s + Math.abs(polyArea(pc)), 0);
      expect(loops.reduce((s, l) => s + polyArea(l), 0)).toBeCloseTo(sum, 0);
      expect(loops.every((l) => polyArea(l) > 0)).toBe(true);
    }
    // skos lewy: jeden wielokąt wklęsły z wcięciem dobudówki (kosze) i ścięciem narożnika
    const left = faceOutlines(r.faces.find((f) => f.key === 'left')!);
    expect(left).toHaveLength(1);
    const pts = left[0].map((p) => `${Math.round(p.u)},${Math.round(p.v)}`);
    expect(pts).toEqual(['0,0', '260,0', '500,240', '740,0', '1000,0', '1000,358', '358,358']);
  });
  it('profile wzdłuż koszy i narożników leżą na swojej płaszczyźnie (nie po drugiej stronie linii)', () => {
    for (const l of r.lines.filter((x) => x.kind === 'hip' || x.kind === 'valley'))
      for (const fi of l.faces) {
        const f = r.faces[fi];
        const s = sideTowardFace(f, l.p, l.q);
        for (const k of [0.2, 0.5, 0.8]) {
          const p = { u: l.p.u + (l.q.u - l.p.u) * k + s.u * 5, v: l.p.v + (l.q.v - l.p.v) * k + s.v * 5 };
          expect(faceContains(f, p)).toBe(true);
        }
      }
  });
});

describe('styk profili przy narożnikach i koszach', () => {
  /** Odległość punktu płaszczyzny od linii narożnika / kosza, cm (w płaszczyźnie) */
  const dist = (f: RoofFace, line: { p: { u: number; v: number }; q: { u: number; v: number } }, x: TS) => {
    const P = planToFace(f, line.p);
    const Q = planToFace(f, line.q);
    const L = Math.hypot(Q.t - P.t, Q.s - P.s);
    return Math.abs((x.t - P.t) * (Q.s - P.s) - (x.s - P.s) * (Q.t - P.t)) / L;
  };
  /** Rogi odcinka szerokości w o osi A–B i cięciach końców */
  const corners = (A: TS, B: TS, w: number, cut0 = 0, cut1 = 0): TS[] => {
    const L = Math.hypot(B.t - A.t, B.s - A.s);
    const ax = { t: (B.t - A.t) / L, s: (B.s - A.s) / L };
    const end = (X: TS, cut: number) => {
      const d = cutDirTS(ax, cut);
      return [-1, 1].map((k) => ({ t: X.t + (d.t * k * w) / 2, s: X.s + (d.s * k * w) / 2 }));
    };
    return [...end(A, cut0), ...end(B, cut1)];
  };

  const a = createAttic({ ...base, ends: ['hip', 'hip'] });
  const roof = atticGrid(a).roof!;
  const W = roof.profileW;

  it('wzdłuż krokwi narożnej biegnie profil przyścienny UD, profile poprzeczne wchodzą w niego końcami pod kątem', () => {
    // CD wzdłuż krokwi narożnej nie miałby czym trzymać końców – jak na ścianie, trzyma je UD
    expect(roof.lineEdge).toBe(atticGrid(a).frame.edge);
    expect(roof.lineW).toBe(ATTIC_EDGE_W);
    const END = ATTIC_CORNER_GAP + ATTIC_EDGE_INSERT;
    let ends = 0;
    for (const [fi, g] of roof.faces.entries()) {
      const lines = roof.lineProfiles.filter((lp) => lp.face === fi);
      for (const l of g.cd) {
        const pts = corners({ t: l.t0, s: l.s }, { t: l.t1, s: l.s }, W, l.cut0, l.cut1);
        // żaden róg odcinka nie wychodzi poza środnik UD (nie przechodzi przez profil ani przez linię narożnika)
        for (const lp of lines) for (const x of pts) expect(dist(g.face, lp.line, x)).toBeGreaterThan(END - 0.01);
        for (const [kind, cut, X] of [[l.end0, l.cut0, { t: l.t0, s: l.s }], [l.end1, l.cut1, { t: l.t1, s: l.s }]] as const) {
          if (kind !== 'hip') continue;
          ends++;
          // koniec cięty równolegle do linii narożnika, wsunięty w UD: między środnikiem a krawędzią półki
          expect(cut).toBeDefined();
          const near = Math.min(...lines.map((lp) => dist(g.face, lp.line, X)));
          expect(near).toBeCloseTo(END, 3);
          expect(near).toBeLessThan(ATTIC_CORNER_GAP + ATTIC_EDGE_W);
        }
      }
    }
    expect(ends).toBeGreaterThan(20);
  });

  it('profile wzdłuż krokwi narożnej: 1 cm od linii, na szczycie połaci narożnej stykają się na ucios', () => {
    const LW = roof.lineW;
    expect(roof.lineProfiles).toHaveLength(8);
    const hip0 = roof.roof.faces.findIndex((f) => f.key === 'hip0');
    const f = roof.roof.faces[hip0];
    const [x, y] = roof.lineProfiles.filter((lp) => lp.face === hip0);
    for (const lp of [x, y]) {
      expect(dist(f, lp.line, lp.a)).toBeCloseTo(ATTIC_CORNER_GAP + LW / 2, 3);
      expect(dist(f, lp.line, lp.b)).toBeCloseTo(ATTIC_CORNER_GAP + LW / 2, 3);
      // krótszy niż linia narożnika nie jest potrzebny: długość cięcia zbliżona do linii, nie dłuższa o więcej niż ucios
      expect(Math.abs(lp.len - lp.line.len)).toBeLessThan(15);
    }
    // wspólny szczyt: rogi końców obu profili pokrywają się (ucios po dwusiecznej), osie się nie krzyżują
    const top = (lp: typeof x) => (lp.a.s > lp.b.s ? { X: lp.a, cut: lp.cutA } : { X: lp.b, cut: lp.cutB });
    const cx = corners(top(x).X, top(x).X === x.a ? x.b : x.a, LW, top(x).cut, 0).slice(0, 2);
    const cy = corners(top(y).X, top(y).X === y.a ? y.b : y.a, LW, top(y).cut, 0).slice(0, 2);
    for (const p of cx) expect(Math.min(...cy.map((q) => Math.hypot(p.t - q.t, p.s - q.s)))).toBeLessThan(0.01);
  });

  it('zestawienie: CD długością cięcia, UD także wzdłuż krokwi narożnych, bez wkrętów na końcach w UD', () => {
    const r = atticRequirement(a);
    const sum = (id: string) => (r.req.pieces[id] ?? []).reduce((s, x) => s + x, 0);
    const cd = roof.faces.flatMap((g) => g.cd).reduce((s, l) => s + mitredLength(l.t1 - l.t0, W, l.cut0, l.cut1), 0) / 100;
    const along = roof.lineProfiles.reduce((s, l) => s + l.len, 0) / 100;
    // profil rusztu tylko w poprzek krokwi; wzdłuż krokwi narożnych profil przyścienny (obwód ścian + 8 odcinków)
    expect(sum(r.grid.profile)).toBeCloseTo(cd, 1);
    expect(sum(roof.lineEdge!)).toBeCloseTo(r.perimeterM + along, 1);
    expect(along).toBeGreaterThan(8 * 6.5);
    // osie odcinków kończą się przed linią narożnika (stare wyliczenie: do samej linii)
    const old = roof.faces.reduce((s, g) => s + faceCdLines(g.face, r.grid.cdSpacing, 10, 100, false).reduce((t, l) => t + l.t1 - l.t0, 0), 0);
    expect(roof.faces.flatMap((g) => g.cd).reduce((t, l) => t + l.t1 - l.t0, 0)).toBeLessThan(old);
    // wieszaki: na profilach poprzecznych i na UD wzdłuż krokwi narożnych
    expect(r.hangers).toBe(roof.faces.flatMap((g) => g.cd).reduce((n, l) => n + l.fix.length, 0) + roof.lineProfiles.reduce((n, l) => n + l.fix.length, 0));
    // system bez profilu przyściennego: wzdłuż krokwi narożnej profil rusztu, końce dochodzą do jego boku i są przykręcone
    const plain = allCeilingSystems().find((x) => x.atticFrame && !x.atticFrame.edge && !x.atticFrame.carrier && x.atticFrame.mount !== 'between');
    if (plain) {
      const rp = atticGrid(createAttic({ ...base, ends: ['hip', 'hip'], systemId: plain.id, woolUnder: 0 }), plain).roof!;
      expect(rp.lineEdge).toBeUndefined();
      expect(rp.lineW).toBe(rp.profileW);
    }
  });

  it('kosz: ruszty obu połaci cofnięte od linii, dwa profile na skosie stykają się w kalenicy dobudówki', () => {
    const b = createAttic({ ...base, pitch: 40, collarHeight: 400, ends: ['hip', 'gable'], wings: [{ id: 'w', side: 'left', at: 500, width: 480, length: 300, end: 'gable' }] });
    const rb = atticGrid(b).roof!;
    const left = rb.roof.faces.findIndex((f) => f.key === 'left');
    const valleys = rb.lineProfiles.filter((lp) => lp.line.kind === 'valley');
    expect(valleys).toHaveLength(4);
    // dalej od linii niż przy narożniku dachu (krawędź wystająca do wnętrza)
    for (const lp of valleys) expect(dist(rb.roof.faces[lp.face], lp.line, lp.a)).toBeGreaterThan(ATTIC_CORNER_GAP + rb.lineW / 2 + 1);
    const [v0, v1] = valleys.filter((lp) => lp.face === left);
    // pełna długość kosza, a nie urwany kawałek; końce spotykają się w jednym punkcie
    expect(v0.len).toBeGreaterThan(v0.line.len - 1);
    const gap = Math.min(...[v0.a, v0.b].flatMap((p) => [v1.a, v1.b].map((q) => Math.hypot(p.t - q.t, p.s - q.s))));
    expect(gap).toBeLessThan(0.01);
  });

  it('ruszt krzyżowy: profile nośne pod krokwiami kulawymi kończą się na boku profilu nośnego wzdłuż narożnika', () => {
    const sys = allCeilingSystems().find((s) => s.atticFrame?.carrier?.cross)!;
    const rc = atticGrid(createAttic({ ...base, ends: ['hip', 'hip'], systemId: sys.id, woolUnder: 0 }), sys).roof!;
    let n = 0;
    for (const [fi, g] of rc.faces.entries()) {
      const lines = rc.lineProfiles.filter((lp) => lp.face === fi);
      for (const c of g.carriers ?? [])
        for (const x of corners({ t: c.t, s: c.s0 }, { t: c.t, s: c.s1 }, rc.carrierW, c.cut0, c.cut1))
          for (const lp of lines) {
            n++;
            expect(dist(g.face, lp.line, x)).toBeGreaterThan(ATTIC_CORNER_GAP + rc.carrierW - 0.01);
          }
    }
    expect(n).toBeGreaterThan(50);
  });
});
