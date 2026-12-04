/**
 * 2D pin-jointed truss analysis with the direct stiffness method.
 *
 * Units: metres, kilonewtons. Axial stiffness EA is in kN
 * (E in GPa × A in cm² × 100). Positive member force = tension.
 */

export interface TrussNode {
  x: number;
  y: number;
  /** Translation fixed in x / y. */
  fixX: boolean;
  fixY: boolean;
  /** Applied load in kN (x to the right, y upwards). */
  fx: number;
  fy: number;
}

export interface TrussMember {
  a: number;
  b: number;
  /** Axial stiffness EA in kN. */
  ea: number;
}

export interface Truss {
  nodes: TrussNode[];
  members: TrussMember[];
}

export interface MemberResult {
  length: number;
  /** Axial force in kN, tension positive. */
  force: number;
  /** Change in length in m, extension positive. */
  elongation: number;
}

export interface TrussResult {
  /** Displacements, [ux, uy] per node, in m. */
  displacements: [number, number][];
  /** Support reactions in kN, [rx, ry] per node (zero where free). */
  reactions: [number, number][];
  members: MemberResult[];
  /** m + r − 2n: 0 is statically determinate, > 0 indeterminate, < 0 a mechanism. */
  determinacy: number;
}

export class TrussError extends Error {}

/** E in GPa and A in cm² to EA in kN. */
export function axialStiffness(eGPa: number, aCm2: number): number {
  return eGPa * aCm2 * 100;
}

export function memberLength(t: Truss, m: TrussMember): number {
  const a = t.nodes[m.a];
  const b = t.nodes[m.b];
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function validate(t: Truss): void {
  if (t.nodes.length < 2) throw new TrussError("Add at least two nodes.");
  if (t.members.length < 1) throw new TrussError("Add at least one member.");
  t.members.forEach((m, i) => {
    if (m.a === m.b) throw new TrussError(`Member ${i + 1} joins a node to itself.`);
    if (memberLength(t, m) < 1e-9) throw new TrussError(`Member ${i + 1} has zero length.`);
    if (!(m.ea > 0)) throw new TrussError(`Member ${i + 1} needs a positive EA.`);
  });
}

/** Solve A·x = b by Gaussian elimination with partial pivoting. Returns null if singular. */
export function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  let scale = 0;
  for (const row of a) for (const v of row) scale = Math.max(scale, Math.abs(v));
  const tol = scale * 1e-12;
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (Math.abs(m[piv][col]) <= tol) return null;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = col + 1; r < n; r++) {
      const f = m[r][col] / m[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = m[r][n];
    for (let c = r + 1; c < n; c++) s -= m[r][c] * x[c];
    x[r] = s / m[r][r];
  }
  return x;
}

export function analyse(t: Truss): TrussResult {
  validate(t);
  const n = t.nodes.length;
  const dof = 2 * n;

  const K: number[][] = Array.from({ length: dof }, () => new Array<number>(dof).fill(0));
  for (const m of t.members) {
    const a = t.nodes[m.a];
    const b = t.nodes[m.b];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const c = (b.x - a.x) / L;
    const s = (b.y - a.y) / L;
    const k = m.ea / L;
    // Global stiffness of a bar: k · [ cc cs; cs ss ] blocks with sign pattern.
    const blk = [
      [c * c, c * s],
      [c * s, s * s],
    ];
    const ids = [2 * m.a, 2 * m.a + 1, 2 * m.b, 2 * m.b + 1];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const sign = i < 2 === j < 2 ? 1 : -1;
        K[ids[i]][ids[j]] += sign * k * blk[i % 2][j % 2];
      }
    }
  }

  const fixed = new Array<boolean>(dof).fill(false);
  const F = new Array<number>(dof).fill(0);
  t.nodes.forEach((nd, i) => {
    fixed[2 * i] = nd.fixX;
    fixed[2 * i + 1] = nd.fixY;
    F[2 * i] = nd.fx;
    F[2 * i + 1] = nd.fy;
  });

  const free: number[] = [];
  for (let i = 0; i < dof; i++) if (!fixed[i]) free.push(i);
  const reactionsCount = dof - free.length;
  if (reactionsCount < 3) {
    throw new TrussError("The truss is not restrained: it needs at least three support reactions.");
  }

  const Kff = free.map((i) => free.map((j) => K[i][j]));
  const Ff = free.map((i) => F[i]);
  const uf = free.length ? solveLinear(Kff, Ff) : [];
  if (!uf) {
    throw new TrussError(
      "The structure is unstable: some part can move without stretching any member. Add a member or a support.",
    );
  }

  const u = new Array<number>(dof).fill(0);
  free.forEach((d, i) => (u[d] = uf[i]));

  const reactions: [number, number][] = t.nodes.map(() => [0, 0]);
  for (let i = 0; i < dof; i++) {
    if (!fixed[i]) continue;
    let r = -F[i];
    for (let j = 0; j < dof; j++) r += K[i][j] * u[j];
    reactions[i >> 1][i & 1] = r;
  }

  const members: MemberResult[] = t.members.map((m) => {
    const a = t.nodes[m.a];
    const b = t.nodes[m.b];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const c = (b.x - a.x) / L;
    const s = (b.y - a.y) / L;
    const elongation = c * (u[2 * m.b] - u[2 * m.a]) + s * (u[2 * m.b + 1] - u[2 * m.a + 1]);
    return { length: L, elongation, force: (m.ea / L) * elongation };
  });

  return {
    displacements: t.nodes.map((_, i) => [u[2 * i], u[2 * i + 1]] as [number, number]),
    reactions,
    members,
    determinacy: t.members.length + reactionsCount - dof,
  };
}
