// Made by Farbod Yekta.
// Hydraulic Pipe Network & Water-Hammer Analyzer - fluid mechanics engine.
// Hardy-Cross loop correction with Darcy-Weisbach / Swamee-Jain friction, pump curve, and Joukowsky surge.

export const G = 9.80665;
export const RHO = 998.2;
export const K_WATER = 2.19e9;
export const NU = 1.004e-6;

export interface Node { id: string; x: number; y: number; elevation: number; demand: number; fixedHead?: number; label: string; }
export interface Pipe { id: string; from: string; to: string; length: number; diameter: number; roughness: number; pump?: Pump; }
export interface Pump { shutoffHead: number; a: number; } // H = Hs - a Q^2
export interface Loop { id: string; pipes: { id: string; sign: 1 | -1 }[]; }

export interface Network { nodes: Node[]; pipes: Pipe[]; loops: Loop[]; }

export interface Solution {
  flows: Record<string, number>;
  heads: Record<string, number>;
  pressures: Record<string, number>;
  velocities: Record<string, number>;
  headloss: Record<string, number>;
  iterations: number;
  maxCorrection: number;
}

export function swameeJain(Re: number, eps: number, D: number) {
  if (Re < 1) return 0.02;
  if (Re < 2300) return 64 / Re;
  return 0.25 / Math.log10(eps / (3.7 * D) + 5.74 / Math.pow(Re, 0.9)) ** 2;
}

export function pipeResistance(p: Pipe, Q: number) {
  const A = (Math.PI * p.diameter * p.diameter) / 4;
  const V = Math.abs(Q) / A;
  const Re = (V * p.diameter) / NU;
  const f = swameeJain(Re, p.roughness, p.diameter);
  // hf = f L V^2 / (2 g D) = r Q |Q|
  const r = (f * p.length) / (2 * G * p.diameter * A * A);
  return { r, f, Re, V };
}

export function headloss(p: Pipe, Q: number) {
  const { r } = pipeResistance(p, Q);
  let h = r * Q * Math.abs(Q);
  if (p.pump && Q > 0) h -= p.pump.shutoffHead - p.pump.a * Q * Q;
  return h;
}

function dHeadloss(p: Pipe, Q: number) {
  const { r } = pipeResistance(p, Q);
  let d = 2 * r * Math.abs(Q);
  if (p.pump && Q > 0) d += 2 * p.pump.a * Q;
  return Math.max(d, 1e-9);
}

/**
 * Global Gradient Algorithm (Todini & Pilati) for looped networks.
 * Unknowns: pipe flows Q and nodal heads H. Pipe equation: H_from - H_to = r Q |Q| - pump head.
 * Pump curve: Hp = Hs - a Q^2 (only for forward flow).
 */
function pipeHead(p: Pipe, Q: number) {
  const { r } = pipeResistance(p, Q);
  let h = r * Q * Math.abs(Q);
  if (p.pump && Q > 0) h -= p.pump.shutoffHead - p.pump.a * Q * Q;
  return h;
}
function pipeGrad(p: Pipe, Q: number) {
  const { r } = pipeResistance(p, Q);
  let d = 2 * r * Math.abs(Q);
  if (p.pump && Q > 0) d += 2 * p.pump.a * Q;
  return Math.max(d, 1e-6);
}

/** Spanning-tree initial flows that satisfy continuity, then Hardy-Cross loop corrections. */
function treeFlows(net: Network): Record<string, number> {
  const Q: Record<string, number> = {};
  net.pipes.forEach((p) => { Q[p.id] = 0; });
  const src = net.nodes.find((n) => n.fixedHead !== undefined)!.id;
  const parent = new Map<string, { node: string; pipe: Pipe }>();
  const seen = new Set([src]);
  const order: string[] = [];
  const queue = [src];
  while (queue.length) {
    const u = queue.shift()!;
    for (const p of net.pipes) {
      const v = p.from === u ? p.to : p.to === u ? p.from : null;
      if (v && !seen.has(v)) { seen.add(v); parent.set(v, { node: u, pipe: p }); queue.push(v); order.push(v); }
    }
  }
  const need: Record<string, number> = {};
  net.nodes.forEach((n) => { need[n.id] = n.demand; });
  for (let i = order.length - 1; i >= 0; i--) {
    const v = order[i];
    const par = parent.get(v)!;
    // flow from parent to v equals subtree demand
    const q = need[v];
    Q[par.pipe.id] = par.pipe.from === par.node ? q : -q;
    need[par.node] += q;
  }
  return Q;
}

export function hardyCross(net: Network, tol = 1e-9, maxIter = 300): Solution {
  const Q = treeFlows(net);
  const pipe = (id: string) => net.pipes.find((p) => p.id === id)!;
  let iter = 0, maxCorr = Infinity;
  for (; iter < maxIter && maxCorr > tol; iter++) {
    maxCorr = 0;
    for (const loop of net.loops) {
      let num = 0, den = 0;
      for (const lp of loop.pipes) {
        const q = Q[lp.id] * lp.sign;
        num += pipeHead(pipe(lp.id), q);
        den += pipeGrad(pipe(lp.id), q);
      }
      const dQ = den > 0 ? -num / den : 0;
      for (const lp of loop.pipes) Q[lp.id] += dQ * lp.sign;
      maxCorr = Math.max(maxCorr, Math.abs(dQ));
    }
  }
  const heads: Record<string, number> = {};
  const src = net.nodes.find((n) => n.fixedHead !== undefined)!;
  heads[src.id] = src.fixedHead!;
  const queue = [src.id];
  while (queue.length) {
    const u = queue.shift()!;
    for (const p of net.pipes) {
      const q = Q[p.id];
      if (p.from === u && heads[p.to] === undefined) { heads[p.to] = heads[u] - pipeHead(p, q); queue.push(p.to); }
      else if (p.to === u && heads[p.from] === undefined) { heads[p.from] = heads[u] + pipeHead(p, q); queue.push(p.from); }
    }
  }
  const flows: Record<string, number> = { ...Q }, pressures: Record<string, number> = {}, velocities: Record<string, number> = {}, hl: Record<string, number> = {};
  net.nodes.forEach((n) => { pressures[n.id] = (heads[n.id] ?? 0) - n.elevation; });
  net.pipes.forEach((p) => { velocities[p.id] = Math.abs(Q[p.id]) / ((Math.PI * p.diameter ** 2) / 4); hl[p.id] = pipeHead(p, Q[p.id]); });
  return { flows, heads, pressures, velocities, headloss: hl, iterations: iter, maxCorrection: maxCorr };
}

function solveLinear(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const A = Ain.map((r, i) => [...r, bin[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    if (Math.abs(A[c][c]) < 1e-18) continue;
    for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = A[r][n]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = Math.abs(A[r][r]) < 1e-18 ? 0 : s / A[r][r]; }
  return x;
}

export const MATERIALS: Record<string, { name: string; E: number; note: string }> = {
  steel: { name: 'Steel', E: 200e9, note: 'welded steel' },
  ductile: { name: 'Ductile iron', E: 165e9, note: 'cement-lined' },
  cast: { name: 'Cast iron', E: 100e9, note: 'grey iron' },
  pvc: { name: 'PVC', E: 3.0e9, note: 'thermoplastic' },
  hdpe: { name: 'HDPE', E: 0.8e9, note: 'polyethylene' },
  concrete: { name: 'Concrete', E: 25e9, note: 'prestressed' },
};

export function waveSpeed(material: string, D: number, e: number, restraint = 1) {
  const E = MATERIALS[material].E;
  return Math.sqrt(K_WATER / RHO / (1 + (K_WATER / E) * (D / e) * restraint));
}

export interface SurgeParams { material: string; D: number; wall: number; length: number; velocity: number; closure: number; }

export function surge(s: SurgeParams) {
  const c = waveSpeed(s.material, s.D, s.wall);
  const period = (2 * s.length) / c; // critical time
  const joukowsky = (c * s.velocity) / G; // head rise, m
  const rapid = s.closure <= period;
  const rise = rapid ? joukowsky : joukowsky * (period / s.closure);
  return { c, period, joukowsky, rise, rapid, pressureKPa: rise * RHO * G / 1000 };
}

/** Pressure head along the pipe at time t after closure start, simplified method-of-characteristics sketch. */
export function surgeProfile(s: SurgeParams, t: number, samples = 120): number[] {
  const r = surge(s);
  const out: number[] = [];
  const tau = Math.min(1, s.closure > 0 ? t / s.closure : 1);
  const amp = r.rise * tau;
  // wave front travels from valve (x = L) toward reservoir (x = 0) and reflects
  const travel = (r.c * t) % (4 * s.length);
  for (let i = 0; i <= samples; i++) {
    const x = (s.length * i) / samples;
    const distFromValve = s.length - x;
    let sign = 1;
    let front = travel;
    if (travel > 2 * s.length) { sign = -1; front = travel - 2 * s.length; }
    if (travel > 4 * s.length - 1e-9) sign = 1;
    const reached = distFromValve <= front || travel >= s.length && travel <= 2 * s.length || (travel > 3 * s.length);
    let h = 0;
    if (travel <= s.length) h = distFromValve <= travel ? amp : 0;
    else if (travel <= 2 * s.length) h = x >= travel - s.length ? amp : amp; // reflected from reservoir? reservoir reflects negative
    else if (travel <= 3 * s.length) h = distFromValve <= travel - 2 * s.length ? -amp : amp;
    else h = -amp;
    void reached; void sign;
    // reservoir boundary x=0 stays 0
    if (i === 0) h = 0;
    out.push(h);
  }
  return out;
}

export function municipalNetwork(demandScale = 1, pumpOn = true): Network {
  const nodes: Node[] = [
    { id: 'R', x: 0.06, y: 0.50, elevation: 0, demand: 0, fixedHead: 62, label: 'Reservoir' },
    { id: 'A', x: 0.28, y: 0.22, elevation: 4, demand: 0.018 * demandScale, label: 'A' },
    { id: 'B', x: 0.55, y: 0.18, elevation: 6, demand: 0.022 * demandScale, label: 'B' },
    { id: 'C', x: 0.82, y: 0.30, elevation: 9, demand: 0.016 * demandScale, label: 'C' },
    { id: 'D', x: 0.30, y: 0.76, elevation: 3, demand: 0.020 * demandScale, label: 'D' },
    { id: 'E', x: 0.57, y: 0.78, elevation: 5, demand: 0.026 * demandScale, label: 'E' },
    { id: 'F', x: 0.84, y: 0.66, elevation: 8, demand: 0.014 * demandScale, label: 'F' },
    { id: 'T', x: 0.94, y: 0.48, elevation: 12, demand: 0.0, label: 'Tank' },
  ];
  const P = (id: string, from: string, to: string, length: number, diameter: number, roughness = 0.00026, pump?: Pump): Pipe => ({ id, from, to, length, diameter, roughness, pump });
  const pipes: Pipe[] = [
    P('P1', 'R', 'A', 420, 0.40, 0.00026, pumpOn ? { shutoffHead: 18, a: 900 } : undefined),
    P('P2', 'R', 'D', 460, 0.35),
    P('P3', 'A', 'B', 380, 0.30),
    P('P4', 'D', 'E', 400, 0.30),
    P('P5', 'A', 'D', 340, 0.25),
    P('P6', 'B', 'E', 360, 0.25),
    P('P7', 'B', 'C', 350, 0.25),
    P('P8', 'E', 'F', 360, 0.25),
    P('P9', 'C', 'F', 300, 0.20),
    P('P10', 'C', 'T', 260, 0.25),
    P('P11', 'F', 'T', 240, 0.20),
  ];
  const loops: Loop[] = [
    { id: 'L1', pipes: [{ id: 'P1', sign: 1 }, { id: 'P5', sign: 1 }, { id: 'P2', sign: -1 }] },
    { id: 'L2', pipes: [{ id: 'P3', sign: 1 }, { id: 'P6', sign: 1 }, { id: 'P4', sign: -1 }, { id: 'P5', sign: -1 }] },
    { id: 'L3', pipes: [{ id: 'P7', sign: 1 }, { id: 'P9', sign: 1 }, { id: 'P8', sign: -1 }, { id: 'P6', sign: -1 }] },
    { id: 'L4', pipes: [{ id: 'P10', sign: 1 }, { id: 'P11', sign: -1 }, { id: 'P9', sign: -1 }] },
  ];
  return { nodes, pipes, loops };
}
