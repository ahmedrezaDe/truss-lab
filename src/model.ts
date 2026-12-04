import { analyse, axialStiffness, Truss, TrussError, TrussResult } from "./solver/truss";

export type Support = "free" | "pin" | "rollerY" | "rollerX";

export interface DocNode {
  x: number;
  y: number;
  support: Support;
  fx: number;
  fy: number;
}

export interface DocMember {
  a: number;
  b: number;
  /** Young's modulus in GPa. */
  e: number;
  /** Cross-section area in cm². */
  area: number;
}

export interface Doc {
  nodes: DocNode[];
  members: DocMember[];
}

export const SUPPORT_LABEL: Record<Support, string> = {
  free: "Free joint",
  pin: "Pin (fixed x and y)",
  rollerY: "Roller (vertical reaction)",
  rollerX: "Roller (horizontal reaction)",
};

export function toTruss(doc: Doc): Truss {
  return {
    nodes: doc.nodes.map((n) => ({
      x: n.x,
      y: n.y,
      fixX: n.support === "pin" || n.support === "rollerX",
      fixY: n.support === "pin" || n.support === "rollerY",
      fx: n.fx,
      fy: n.fy,
    })),
    members: doc.members.map((m) => ({ a: m.a, b: m.b, ea: axialStiffness(m.e, m.area) })),
  };
}

export type Outcome = { ok: true; result: TrussResult } | { ok: false; message: string };

export function solve(doc: Doc): Outcome {
  try {
    return { ok: true, result: analyse(toTruss(doc)) };
  } catch (e) {
    if (e instanceof TrussError) return { ok: false, message: e.message };
    throw e;
  }
}

/** Remove a node and the members attached to it, re-indexing the rest. */
export function removeNode(doc: Doc, index: number): Doc {
  return {
    nodes: doc.nodes.filter((_, i) => i !== index),
    members: doc.members
      .filter((m) => m.a !== index && m.b !== index)
      .map((m) => ({ ...m, a: m.a > index ? m.a - 1 : m.a, b: m.b > index ? m.b - 1 : m.b })),
  };
}

export function removeMember(doc: Doc, index: number): Doc {
  return { ...doc, members: doc.members.filter((_, i) => i !== index) };
}

export function clone(doc: Doc): Doc {
  return JSON.parse(JSON.stringify(doc));
}
