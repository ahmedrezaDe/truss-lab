import { describe, expect, it } from "vitest";
import { analyse, axialStiffness, solveLinear, Truss, TrussError } from "./truss";

const EA = axialStiffness(210, 20); // 420 000 kN

const node = (x: number, y: number, fixX = false, fixY = false, fx = 0, fy = 0) => ({
  x,
  y,
  fixX,
  fixY,
  fx,
  fy,
});

describe("solveLinear", () => {
  it("solves a 3x3 system", () => {
    const x = solveLinear(
      [
        [2, 1, -1],
        [-3, -1, 2],
        [-2, 1, 2],
      ],
      [8, -11, -3],
    )!;
    expect(x[0]).toBeCloseTo(2, 10);
    expect(x[1]).toBeCloseTo(3, 10);
    expect(x[2]).toBeCloseTo(-1, 10);
  });
  it("returns null for a singular matrix", () => {
    expect(
      solveLinear(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });
});

describe("axialStiffness", () => {
  it("converts GPa and cm² to kN", () => {
    expect(axialStiffness(210, 20)).toBe(420000);
  });
});

describe("symmetric triangle", () => {
  // Pin at A, roller at B, 10 kN down at the apex C. Method of joints by hand:
  // reactions 5 kN each, legs carry 5√2 in compression, the base 5 kN in tension.
  const truss: Truss = {
    nodes: [node(0, 0, true, true), node(4, 0, false, true), node(2, 2, false, false, 0, -10)],
    members: [
      { a: 0, b: 2, ea: EA },
      { a: 1, b: 2, ea: EA },
      { a: 0, b: 1, ea: EA },
    ],
  };
  const r = analyse(truss);

  it("finds the support reactions", () => {
    expect(r.reactions[0][0]).toBeCloseTo(0, 9);
    expect(r.reactions[0][1]).toBeCloseTo(5, 9);
    expect(r.reactions[1][1]).toBeCloseTo(5, 9);
  });
  it("finds the member forces", () => {
    expect(r.members[0].force).toBeCloseTo(-5 * Math.SQRT2, 9);
    expect(r.members[1].force).toBeCloseTo(-5 * Math.SQRT2, 9);
    expect(r.members[2].force).toBeCloseTo(5, 9);
  });
  it("is statically determinate", () => {
    expect(r.determinacy).toBe(0);
  });
  it("deflects the apex downwards and the roller outwards", () => {
    expect(r.displacements[2][1]).toBeLessThan(0);
    expect(r.displacements[1][0]).toBeGreaterThan(0);
  });
});

describe("right-angle bracket", () => {
  // A(0,0) and B(0,3) pinned, C(4,0) free with 12 kN down.
  // BC has vertical component 12 → F = 12·5/3 = 20 (tension); AC = 16 (compression).
  const truss: Truss = {
    nodes: [node(0, 0, true, true), node(0, 3, true, true), node(4, 0, false, false, 0, -12)],
    members: [
      { a: 0, b: 2, ea: EA },
      { a: 1, b: 2, ea: EA },
    ],
  };
  const r = analyse(truss);

  it("matches the hand solution", () => {
    expect(r.members[0].force).toBeCloseTo(-16, 9);
    expect(r.members[1].force).toBeCloseTo(20, 9);
  });
  it("matches the closed-form deflection of the free joint", () => {
    // Unit-load method: δ = Σ N·n·L/EA, here with n = N/12 for a 12 kN load.
    const L1 = 4;
    const L2 = 5;
    const dy = (16 * (16 / 12) * L1 + 20 * (20 / 12) * L2) / EA;
    expect(r.displacements[2][1]).toBeCloseTo(-dy, 12);
  });
  it("is indeterminate-free: m + r = 2n", () => {
    expect(r.determinacy).toBe(0);
  });
});

describe("single bar", () => {
  it("elongates by PL/EA", () => {
    const truss: Truss = {
      nodes: [node(0, 0, true, true), node(5, 0, false, true, 30, 0)],
      members: [{ a: 0, b: 1, ea: EA }],
    };
    const r = analyse(truss);
    expect(r.members[0].force).toBeCloseTo(30, 9);
    expect(r.displacements[1][0]).toBeCloseTo((30 * 5) / EA, 14);
    expect(r.reactions[0][0]).toBeCloseTo(-30, 9);
  });
});

describe("Warren truss", () => {
  // Span 12 m, depth 3 m, joints every 3 m along the bottom chord.
  const truss: Truss = {
    nodes: [
      node(0, 0, true, true),
      node(6, 0, false, false, 0, -20),
      node(12, 0, false, true),
      node(3, 3),
      node(9, 3),
    ],
    members: [
      { a: 0, b: 1, ea: EA },
      { a: 1, b: 2, ea: EA },
      { a: 3, b: 4, ea: EA },
      { a: 0, b: 3, ea: EA },
      { a: 3, b: 1, ea: EA },
      { a: 1, b: 4, ea: EA },
      { a: 4, b: 2, ea: EA },
    ],
  };
  const r = analyse(truss);

  it("splits a central load equally between the supports", () => {
    expect(r.reactions[0][1]).toBeCloseTo(10, 9);
    expect(r.reactions[2][1]).toBeCloseTo(10, 9);
  });
  it("puts the top chord in compression and the bottom in tension", () => {
    // Cut through the middle: M about the bottom joint under the load gives the chord force.
    // 10 kN · 6 m = 60 kN·m = C · 3 m → C = 20 kN.
    expect(r.members[2].force).toBeCloseTo(-20, 9);
    // 10 kN · 3 m = 30 kN·m = T · 3 m → T = 10 kN in the first bottom panel.
    expect(r.members[0].force).toBeCloseTo(10, 9);
  });
  it("is symmetric", () => {
    expect(r.members[0].force).toBeCloseTo(r.members[1].force, 9);
    expect(r.members[3].force).toBeCloseTo(r.members[6].force, 9);
    expect(r.members[4].force).toBeCloseTo(r.members[5].force, 9);
  });
  it("satisfies global equilibrium", () => {
    const sx = r.reactions.reduce((s, q) => s + q[0], 0);
    const sy = r.reactions.reduce((s, q) => s + q[1], 0);
    expect(sx).toBeCloseTo(0, 9);
    expect(sy).toBeCloseTo(20, 9);
  });
  it("scales linearly with the load", () => {
    const doubled = analyse({
      ...truss,
      nodes: truss.nodes.map((n) => ({ ...n, fx: n.fx * 2, fy: n.fy * 2 })),
    });
    r.members.forEach((m, i) => expect(doubled.members[i].force).toBeCloseTo(2 * m.force, 9));
  });
  it("is statically determinate", () => {
    expect(r.determinacy).toBe(0);
  });
});

describe("statically indeterminate truss", () => {
  // Square with both diagonals: one redundant member. Load along the top edge.
  const truss: Truss = {
    nodes: [
      node(0, 0, true, true),
      node(4, 0, false, true),
      node(4, 4, false, false, 0, 0),
      node(0, 4, false, false, 10, 0),
    ],
    members: [
      { a: 0, b: 1, ea: EA },
      { a: 1, b: 2, ea: EA },
      { a: 2, b: 3, ea: EA },
      { a: 3, b: 0, ea: EA },
      { a: 0, b: 2, ea: EA },
      { a: 1, b: 3, ea: EA },
    ],
  };
  const r = analyse(truss);

  it("reports one degree of indeterminacy", () => {
    expect(r.determinacy).toBe(1);
  });
  it("still satisfies equilibrium", () => {
    expect(r.reactions[0][0]).toBeCloseTo(-10, 9);
    expect(r.reactions[0][1] + r.reactions[1][1]).toBeCloseTo(0, 9);
  });
  it("shares the load between both diagonals", () => {
    // Equal-area diagonals of equal length: shear is split by compatibility, so the
    // result differs from the determinate (single-diagonal) answer of 10·√2.
    const only = Math.abs(r.members[4].force) + Math.abs(r.members[5].force);
    expect(only).toBeGreaterThan(0);
    expect(Math.abs(r.members[4].force)).toBeLessThan(10 * Math.SQRT2);
  });
});

describe("error handling", () => {
  it("rejects a square without a diagonal as a mechanism", () => {
    const truss: Truss = {
      nodes: [
        node(0, 0, true, true),
        node(4, 0, false, true),
        node(4, 4, false, false, 0, -5),
        node(0, 4),
      ],
      members: [
        { a: 0, b: 1, ea: EA },
        { a: 1, b: 2, ea: EA },
        { a: 2, b: 3, ea: EA },
        { a: 3, b: 0, ea: EA },
      ],
    };
    expect(() => analyse(truss)).toThrow(/unstable/);
  });
  it("rejects too few supports", () => {
    const truss: Truss = {
      nodes: [node(0, 0, true, true), node(4, 0, false, false, 0, -1)],
      members: [{ a: 0, b: 1, ea: EA }],
    };
    expect(() => analyse(truss)).toThrow(TrussError);
  });
  it("rejects a zero-length member", () => {
    const truss: Truss = {
      nodes: [node(0, 0, true, true), node(0, 0, true, true)],
      members: [{ a: 0, b: 1, ea: EA }],
    };
    expect(() => analyse(truss)).toThrow(/zero length/);
  });
  it("rejects a member joined to itself", () => {
    const truss: Truss = {
      nodes: [node(0, 0, true, true), node(1, 0, false, true)],
      members: [{ a: 0, b: 0, ea: EA }],
    };
    expect(() => analyse(truss)).toThrow(/itself/);
  });
});
