import type { Doc } from "./model";

const E = 210;
const A = 20;

const n = (x: number, y: number, support: "free" | "pin" | "rollerY" | "rollerX" = "free", fx = 0, fy = 0) => ({
  x,
  y,
  support,
  fx,
  fy,
});
const m = (a: number, b: number) => ({ a, b, e: E, area: A });

export interface Preset {
  id: string;
  name: string;
  note: string;
  doc: Doc;
}

export const PRESETS: Preset[] = [
  {
    id: "triangle",
    name: "Simple triangle",
    note: "The textbook starter: pin, roller, one load at the apex.",
    doc: {
      nodes: [n(0, 0, "pin"), n(4, 0, "rollerY"), n(2, 2, "free", 0, -10)],
      members: [m(0, 2), m(1, 2), m(0, 1)],
    },
  },
  {
    id: "warren",
    name: "Warren bridge",
    note: "12 m span with three joint loads on the bottom chord.",
    doc: {
      nodes: [
        n(0, 0, "pin"),
        n(3, 0, "free", 0, -15),
        n(6, 0, "free", 0, -15),
        n(9, 0, "free", 0, -15),
        n(12, 0, "rollerY"),
        n(1.5, 2.5),
        n(4.5, 2.5),
        n(7.5, 2.5),
        n(10.5, 2.5),
      ],
      members: [
        m(0, 1),
        m(1, 2),
        m(2, 3),
        m(3, 4),
        m(5, 6),
        m(6, 7),
        m(7, 8),
        m(0, 5),
        m(5, 1),
        m(1, 6),
        m(6, 2),
        m(2, 7),
        m(7, 3),
        m(3, 8),
        m(8, 4),
      ],
    },
  },
  {
    id: "pratt",
    name: "Pratt truss",
    note: "Verticals in compression, diagonals in tension under gravity.",
    doc: {
      nodes: [
        n(0, 0, "pin"),
        n(3, 0, "free", 0, -20),
        n(6, 0, "free", 0, -20),
        n(9, 0, "free", 0, -20),
        n(12, 0, "rollerY"),
        n(3, 3),
        n(6, 3),
        n(9, 3),
      ],
      members: [
        m(0, 1),
        m(1, 2),
        m(2, 3),
        m(3, 4),
        m(5, 6),
        m(6, 7),
        m(0, 5),
        m(7, 4),
        m(1, 5),
        m(2, 6),
        m(3, 7),
        m(5, 2),
        m(7, 2),
      ],
    },
  },
  {
    id: "bracket",
    name: "Wall bracket",
    note: "Two members hold a sign off a wall. Load hangs from the tip.",
    doc: {
      nodes: [n(0, 0, "pin"), n(0, 3, "pin"), n(4, 0, "free", 0, -12)],
      members: [m(0, 2), m(1, 2)],
    },
  },
  {
    id: "redundant",
    name: "Braced square",
    note: "Both diagonals: statically indeterminate by one.",
    doc: {
      nodes: [n(0, 0, "pin"), n(4, 0, "rollerY"), n(4, 4), n(0, 4, "free", 10, 0)],
      members: [m(0, 1), m(1, 2), m(2, 3), m(3, 0), m(0, 2), m(1, 3)],
    },
  },
  {
    id: "mechanism",
    name: "Square, no brace",
    note: "A mechanism: it folds flat. Watch how the solver reports it.",
    doc: {
      nodes: [n(0, 0, "pin"), n(4, 0, "rollerY"), n(4, 4, "free", 0, -5), n(0, 4)],
      members: [m(0, 1), m(1, 2), m(2, 3), m(3, 0)],
    },
  },
];
