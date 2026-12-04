import "./style.css";
import {
  clone,
  Doc,
  removeMember,
  removeNode,
  solve,
  Support,
  SUPPORT_LABEL,
  Outcome,
} from "./model";
import { PRESETS } from "./presets";

type Tool = "select" | "node" | "member";

const SNAP = 0.25;
const FY_DEFAULT = 355;

const state = {
  doc: clone(PRESETS[1].doc),
  presetId: PRESETS[1].id,
  tool: "select" as Tool,
  selNode: -1,
  selMember: -1,
  pending: -1,
  dragging: -1,
  deflection: 100,
  fy: FY_DEFAULT,
  view: { x0: 0, y0: 0, scale: 40 },
};

let outcome: Outcome = solve(state.doc);

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <div class="sheet">
    <div class="toolrow">
      <div class="tools" role="radiogroup" aria-label="Tool"></div>
      <label class="inline">Example
        <select id="preset"></select>
      </label>
      <button id="fit" type="button">Fit view</button>
      <button id="clear" type="button">Clear</button>
      <label class="inline grow">Deflection
        <input id="defl" type="range" min="0" max="300" step="5" />
        <output id="deflOut"></output>
      </label>
    </div>
    <div class="frame">
      <div class="zones top" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<span>${n}</span>`).join("")}</div>
      <div class="zones left" aria-hidden="true">${["A", "B", "C", "D"].map((n) => `<span>${n}</span>`).join("")}</div>
      <div class="canvas" id="canvas"></div>
      <div class="titleblock">
        <div class="tb-name">
          <h1>Truss Lab</h1>
          <p>Draw a pin-jointed truss, add supports and loads, and read every member force, reaction and deflection. The solver runs in your browser.</p>
          <p class="legend"><span><i class="sw t"></i>Tension</span> <span><i class="sw c"></i>Compression</span> <span><i class="sw z"></i>Zero force</span> <span><i class="sw r"></i>Reaction</span></p>
        </div>
        <div id="status" class="tb-status"></div>
        <div id="inspector" class="tb-insp"></div>
      </div>
    </div>
    <p class="hint" id="hint"></p>
    <div id="table" class="schedules"></div>
    <footer class="foot">
      Tension is positive. Units: m, kN, GPa, cm². Direct stiffness method, small displacements, linear elastic.
    </footer>
  </div>
`;

const canvas = document.querySelector<HTMLDivElement>("#canvas")!;
const hint = document.querySelector<HTMLParagraphElement>("#hint")!;

/* ---------- helpers ---------- */

const fmt = (v: number, d = 2) => {
  const r = Math.abs(v) < 0.5 * 10 ** -d ? 0 : v;
  return r.toFixed(d).replace("-", "−");
};
const snap = (v: number) => Math.round(v / SNAP) * SNAP;
const sx = (x: number) => state.view.x0 + x * state.view.scale;
const sy = (y: number) => state.view.y0 - y * state.view.scale;

function fitView() {
  const w = canvas.clientWidth || 800;
  const h = canvas.clientHeight || 520;
  const ns = state.doc.nodes;
  let minX = 0;
  let maxX = 10;
  let minY = 0;
  let maxY = 5;
  if (ns.length) {
    minX = Math.min(...ns.map((n) => n.x));
    maxX = Math.max(...ns.map((n) => n.x));
    minY = Math.min(...ns.map((n) => n.y));
    maxY = Math.max(...ns.map((n) => n.y));
  }
  const spanX = Math.max(maxX - minX, 6);
  const spanY = Math.max(maxY - minY, 4);
  const padX = 70;
  const padTop = 60;
  const padBottom = 80;
  const scale = Math.min((w - 2 * padX) / spanX, (h - padTop - padBottom) / spanY, 80);
  const cx = (minX + maxX) / 2;
  state.view.scale = scale;
  state.view.x0 = w / 2 - cx * scale;
  const cy = (minY + maxY) / 2;
  state.view.y0 = padTop + (h - padTop - padBottom) / 2 + cy * scale;
}

function setDoc(doc: Doc, presetId: string) {
  state.doc = doc;
  state.presetId = presetId;
  state.selNode = -1;
  state.selMember = -1;
  state.pending = -1;
  fitView();
  refresh();
}

/* ---------- canvas drawing ---------- */

function arrow(x1: number, y1: number, x2: number, y2: number, cls: string) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const hx = x2 - ux * 9;
  const hy = y2 - uy * 9;
  return `<g class="${cls}"><line x1="${x1}" y1="${y1}" x2="${hx}" y2="${hy}"/><polygon points="${x2},${y2} ${hx - uy * 4.5},${hy + ux * 4.5} ${hx + uy * 4.5},${hy - ux * 4.5}"/></g>`;
}

function supportShape(i: number) {
  const n = state.doc.nodes[i];
  if (n.support === "free") return "";
  const x = sx(n.x);
  const y = sy(n.y);
  const rot = n.support === "rollerX" ? 90 : 0;
  const roller = n.support !== "pin";
  const tri = `<polygon class="sup" points="0,0 -13,22 13,22"/>`;
  const wheel = roller
    ? `<circle class="sup" cx="-6" cy="27" r="4.5"/><circle class="sup" cx="6" cy="27" r="4.5"/><line class="ground" x1="-16" y1="32" x2="16" y2="32"/>`
    : `<line class="ground" x1="-17" y1="22" x2="17" y2="22"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${rot})">${tri}${wheel}</g>`;
}

let intro = true;
function draw() {
  const w = canvas.clientWidth || 800;
  const h = canvas.clientHeight || 520;
  const { doc } = state;
  const res = outcome.ok ? outcome.result : null;
  const maxN = res ? Math.max(1e-9, ...res.members.map((m) => Math.abs(m.force))) : 1;

  // Grid
  const step = state.view.scale >= 24 ? 1 : 2;
  const gx0 = Math.floor((0 - state.view.x0) / state.view.scale / step) * step;
  const gx1 = Math.ceil((w - state.view.x0) / state.view.scale / step) * step;
  const gy0 = Math.floor((state.view.y0 - h) / state.view.scale / step) * step;
  const gy1 = Math.ceil(state.view.y0 / state.view.scale / step) * step;
  let grid = "";
  for (let gx = gx0; gx <= gx1; gx += step) grid += `<line class="${gx % 5 === 0 ? "maj" : ""}" x1="${sx(gx)}" y1="0" x2="${sx(gx)}" y2="${h}"/>`;
  for (let gy = gy0; gy <= gy1; gy += step) grid += `<line class="${gy % 5 === 0 ? "maj" : ""}" x1="0" y1="${sy(gy)}" x2="${w}" y2="${sy(gy)}"/>`;

  // Deflected shape
  let defl = "";
  if (res) {
    const maxD = Math.max(1e-12, ...res.displacements.map((d) => Math.hypot(d[0], d[1])));
    const span = Math.max(...doc.nodes.map((n) => n.x)) - Math.min(...doc.nodes.map((n) => n.x));
    const auto = (0.04 * Math.max(span, 4)) / maxD;
    const k = (auto * state.deflection) / 100;
    if (state.deflection > 0) {
      const p = (i: number) => {
        const n = doc.nodes[i];
        return [sx(n.x + res.displacements[i][0] * k), sy(n.y + res.displacements[i][1] * k)];
      };
      defl = doc.members
        .map((m) => {
          const [x1, y1] = p(m.a);
          const [x2, y2] = p(m.b);
          return `<line class="defl" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
        })
        .join("");
      const out = document.querySelector<HTMLOutputElement>("#deflOut")!;
      out.textContent = `×${Math.round(k)}`;
    }
  }

  // Members
  const members = doc.members
    .map((m, i) => {
      const a = doc.nodes[m.a];
      const b = doc.nodes[m.b];
      const r = res?.members[i];
      let cls = "mem";
      let wpx = 4;
      if (r) {
        const rel = Math.abs(r.force) / maxN;
        wpx = 3 + 8 * rel;
        cls += rel < 1e-4 ? " zero" : r.force > 0 ? " ten" : " com";
      }
      if (i === state.selMember) cls += " sel";
      const mx = (sx(a.x) + sx(b.x)) / 2;
      const my = (sy(a.y) + sy(b.y)) / 2;
      const longEnough = Math.hypot(sx(b.x) - sx(a.x), sy(b.y) - sy(a.y)) > 52;
      const label = r && longEnough ? `<text class="flabel" x="${mx}" y="${my - 9}">${fmt(r.force, 1)}</text>` : "";
      return `<g data-member="${i}"><line class="hit" x1="${sx(a.x)}" y1="${sy(a.y)}" x2="${sx(b.x)}" y2="${sy(b.y)}"/><line class="${cls}" style="stroke-width:${wpx.toFixed(1)}px" x1="${sx(a.x)}" y1="${sy(a.y)}" x2="${sx(b.x)}" y2="${sy(b.y)}"/>${label}</g>`;
    })
    .join("");

  // Supports, loads, reactions
  const supports = doc.nodes.map((_, i) => supportShape(i)).join("");
  const loads = doc.nodes
    .map((n, i) => {
      const x = sx(n.x);
      const y = sy(n.y);
      let s = "";
      if (n.fy !== 0) {
        const d = Math.sign(n.fy);
        s += arrow(x, y - d * 58, x, y - d * 12, "load");
        s += `<text class="llabel" x="${x + 8}" y="${y - d * 40}">${fmt(Math.abs(n.fy), 1)} kN</text>`;
      }
      if (n.fx !== 0) {
        const d = Math.sign(n.fx);
        s += arrow(x - d * 58, y, x - d * 12, y, "load");
        s += `<text class="llabel" x="${x - d * 58}" y="${y - 8}">${fmt(Math.abs(n.fx), 1)} kN</text>`;
      }
      void i;
      return s;
    })
    .join("");
  let reacts = "";
  if (res) {
    res.reactions.forEach((r, i) => {
      const n = doc.nodes[i];
      const x = sx(n.x);
      const y = sy(n.y);
      if (Math.abs(r[1]) > 1e-9) {
        const d = Math.sign(r[1]);
        // Arrow points in the direction the support pushes on the truss.
        reacts += arrow(x, y + d * 62, x, y + d * 40, "react");
        reacts += `<text class="rlabel" x="${x + 8}" y="${y + d * 62 + (d > 0 ? 12 : -4)}">${fmt(r[1], 1)}</text>`;
      }
      if (Math.abs(r[0]) > 1e-9) {
        const d = Math.sign(r[0]);
        reacts += arrow(x - d * 62, y + 30, x - d * 40, y + 30, "react");
        reacts += `<text class="rlabel" x="${x - d * 62}" y="${y + 46}">${fmt(r[0], 1)}</text>`;
      }
    });
  }

  // Nodes
  const nodes = doc.nodes
    .map((n, i) => {
      let cls = "node";
      if (i === state.selNode) cls += " sel";
      if (i === state.pending) cls += " pend";
      return `<g data-node="${i}"><circle class="nhit" cx="${sx(n.x)}" cy="${sy(n.y)}" r="16"/><circle class="${cls}" cx="${sx(n.x)}" cy="${sy(n.y)}" r="6.5"/><text class="nlabel" x="${sx(n.x) + 10}" y="${sy(n.y) + 18}">${i + 1}</text></g>`;
    })
    .join("");

  canvas.innerHTML = `<svg id="svg" class="${intro ? "intro" : ""}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Truss with member forces. Blue is tension, red is compression."><g class="grid">${grid}</g>${defl}${supports}${members}${loads}${reacts}${nodes}</svg>`;
  intro = false;
}

/* ---------- side panel ---------- */

function statusHtml() {
  if (!outcome.ok) return `<div class="card warn" role="alert"><h2>Can't solve yet</h2><p>${outcome.message}</p></div>`;
  const r = outcome.result;
  const forces = r.members.map((m) => m.force);
  const maxT = Math.max(0, ...forces);
  const maxC = Math.min(0, ...forces);
  const maxD = Math.max(...r.displacements.map((d) => Math.hypot(d[0], d[1])));
  const det =
    r.determinacy === 0
      ? "Statically determinate"
      : r.determinacy > 0
        ? `Indeterminate to degree ${r.determinacy}`
        : "Mechanism";
  return `<div class="card"><h2>Result</h2>
    <dl class="stats">
      <div><dt>Largest tension</dt><dd class="t">${fmt(maxT, 1)} kN</dd></div>
      <div><dt>Largest compression</dt><dd class="c">${fmt(maxC, 1)} kN</dd></div>
      <div><dt>Largest deflection</dt><dd>${fmt(maxD * 1000, 2)} mm</dd></div>
      <div class="wide"><dt>Check</dt><dd>${det}</dd></div>
    </dl></div>`;
}

function inspectorHtml() {
  const { doc } = state;
  if (state.selNode >= 0) {
    const n = doc.nodes[state.selNode];
    const opts = (Object.keys(SUPPORT_LABEL) as Support[])
      .map((k) => `<option value="${k}"${k === n.support ? " selected" : ""}>${SUPPORT_LABEL[k]}</option>`)
      .join("");
    return `<div class="card"><h2>Joint ${state.selNode + 1}</h2>
      <div class="grid2">
        <label>x (m)<input data-f="x" type="number" step="0.25" value="${n.x}" /></label>
        <label>y (m)<input data-f="y" type="number" step="0.25" value="${n.y}" /></label>
        <label>Load Fx (kN, right +)<input data-f="fx" type="number" step="1" value="${n.fx}" /></label>
        <label>Load Fy (kN, up +)<input data-f="fy" type="number" step="1" value="${n.fy}" /></label>
      </div>
      <label class="full">Support<select data-f="support">${opts}</select></label>
      <button type="button" class="danger" data-act="delnode">Delete joint</button></div>`;
  }
  if (state.selMember >= 0) {
    const m = doc.members[state.selMember];
    return `<div class="card"><h2>Member ${state.selMember + 1} <span class="sub">joints ${m.a + 1}–${m.b + 1}</span></h2>
      <div class="grid2">
        <label>E (GPa)<input data-m="e" type="number" step="10" min="1" value="${m.e}" /></label>
        <label>Area (cm²)<input data-m="area" type="number" step="1" min="0.1" value="${m.area}" /></label>
      </div>
      <button type="button" class="danger" data-act="delmember">Delete member</button></div>`;
  }
  return `<div class="card quiet"><h2>Nothing selected</h2><p>Select a joint to set its position, support or load. Select a member to change its material and area. Steel is 210 GPa.</p></div>`;
}

function tableHtml() {
  if (!outcome.ok) return "";
  const r = outcome.result;
  const rows = r.members
    .map((m, i) => {
      const mem = state.doc.members[i];
      const stress = (m.force / mem.area) * 10; // kN/cm² → MPa
      const util = Math.abs(stress) / state.fy;
      const kind = Math.abs(m.force) < 1e-6 ? "zero" : m.force > 0 ? "T" : "C";
      const warn = util > 1 ? " over" : "";
      return `<tr data-row="${i}" class="${i === state.selMember ? "on" : ""}">
        <td>${i + 1}</td><td>${mem.a + 1}–${mem.b + 1}</td><td class="num">${fmt(m.length, 2)}</td>
        <td class="num ${kind}">${fmt(m.force, 2)}</td><td class="kind ${kind}">${kind === "zero" ? "0" : kind}</td>
        <td class="num${warn}">${fmt(stress, 0)}</td><td class="num${warn}">${fmt(util * 100, 0)}%</td></tr>`;
    })
    .join("");
  const reacts = r.reactions
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => Math.abs(q[0]) > 1e-9 || Math.abs(q[1]) > 1e-9)
    .map(
      ({ q, i }) =>
        `<tr><td>${i + 1}</td><td class="num">${fmt(q[0], 2)}</td><td class="num">${fmt(q[1], 2)}</td></tr>`,
    )
    .join("");
  return `<div class="card"><h2>Member forces</h2>
    <label class="inline fy">Yield strength (MPa)<input id="fy" type="number" min="1" step="5" value="${state.fy}" /></label>
    <div class="scroll"><table><thead><tr><th>#</th><th>Joints</th><th>L (m)</th><th>N (kN)</th><th></th><th>σ (MPa)</th><th>σ/fy</th></tr></thead><tbody>${rows}</tbody></table></div></div>
    <div class="card"><h2>Support reactions</h2><table class="rt"><thead><tr><th>Joint</th><th>Rx (kN)</th><th>Ry (kN)</th></tr></thead><tbody>${reacts}</tbody></table></div>`;
}

function renderSide() {
  document.querySelector("#status")!.innerHTML = statusHtml();
  document.querySelector("#inspector")!.innerHTML = inspectorHtml();
  document.querySelector("#table")!.innerHTML = tableHtml();
}

const HINTS: Record<Tool, string> = {
  select: "Click a joint or member to edit it. Drag a joint to move it. Delete removes the selection.",
  node: "Click on empty space to place a joint. Positions snap to 0.25 m.",
  member: "Click one joint, then another, to connect them with a member. Esc cancels.",
};

function renderTools() {
  const tools: [Tool, string][] = [
    ["select", "Select"],
    ["node", "Add joint"],
    ["member", "Add member"],
  ];
  document.querySelector(".tools")!.innerHTML = tools
    .map(
      ([t, l]) =>
        `<button type="button" role="radio" aria-checked="${state.tool === t}" data-tool="${t}" class="${state.tool === t ? "on" : ""}">${l}</button>`,
    )
    .join("");
  hint.textContent = state.pending >= 0 ? `Joint ${state.pending + 1} chosen. Click the joint to connect it to.` : HINTS[state.tool];
}

function refresh(redrawPanel = true) {
  outcome = solve(state.doc);
  draw();
  if (redrawPanel) renderSide();
  renderTools();
}

/* ---------- events ---------- */

const presetSel = document.querySelector<HTMLSelectElement>("#preset")!;
presetSel.innerHTML =
  PRESETS.map((p) => `<option value="${p.id}">${p.name}</option>`).join("") + `<option value="custom">Your own</option>`;
presetSel.value = state.presetId;
presetSel.addEventListener("change", () => {
  const p = PRESETS.find((q) => q.id === presetSel.value);
  if (p) setDoc(clone(p.doc), p.id);
});

const defl = document.querySelector<HTMLInputElement>("#defl")!;
defl.value = String(state.deflection);
defl.addEventListener("input", () => {
  state.deflection = Number(defl.value);
  draw();
});

document.querySelector("#fit")!.addEventListener("click", () => {
  fitView();
  draw();
});
document.querySelector("#clear")!.addEventListener("click", () => {
  presetSel.value = "custom";
  setDoc({ nodes: [], members: [] }, "custom");
  state.tool = "node";
  renderTools();
});

document.querySelector(".tools")!.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-tool]");
  if (!b) return;
  state.tool = b.dataset.tool as Tool;
  state.pending = -1;
  refresh(false);
});

function markCustom() {
  state.presetId = "custom";
  presetSel.value = "custom";
}

function worldFromEvent(e: PointerEvent) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: snap((e.clientX - rect.left - state.view.x0) / state.view.scale),
    y: snap((state.view.y0 - (e.clientY - rect.top)) / state.view.scale),
  };
}

canvas.addEventListener("pointerdown", (e) => {
  const target = e.target as Element;
  const nodeEl = target.closest<SVGGElement>("[data-node]");
  const memEl = target.closest<SVGGElement>("[data-member]");

  if (state.tool === "node" && !nodeEl) {
    const p = worldFromEvent(e);
    if (state.doc.nodes.some((n) => n.x === p.x && n.y === p.y)) return;
    state.doc.nodes.push({ x: p.x, y: p.y, support: "free", fx: 0, fy: 0 });
    state.selNode = state.doc.nodes.length - 1;
    state.selMember = -1;
    markCustom();
    refresh();
    return;
  }
  if (state.tool === "member" && nodeEl) {
    const i = Number(nodeEl.dataset.node);
    if (state.pending < 0) {
      state.pending = i;
    } else if (state.pending !== i) {
      const a = Math.min(state.pending, i);
      const b = Math.max(state.pending, i);
      if (!state.doc.members.some((m) => Math.min(m.a, m.b) === a && Math.max(m.a, m.b) === b)) {
        state.doc.members.push({ a, b, e: 210, area: 20 });
        markCustom();
      }
      state.pending = -1;
    }
    refresh();
    return;
  }
  if (state.tool === "select") {
    if (nodeEl) {
      state.selNode = Number(nodeEl.dataset.node);
      state.selMember = -1;
      state.dragging = state.selNode;
      canvas.setPointerCapture(e.pointerId);
    } else if (memEl) {
      state.selMember = Number(memEl.dataset.member);
      state.selNode = -1;
    } else {
      state.selNode = -1;
      state.selMember = -1;
    }
    refresh();
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (state.dragging < 0) return;
  const p = worldFromEvent(e);
  const n = state.doc.nodes[state.dragging];
  if (n.x === p.x && n.y === p.y) return;
  n.x = p.x;
  n.y = p.y;
  markCustom();
  refresh(false);
  // Keep the coordinate fields of the open inspector in step with the drag.
  const fx = document.querySelector<HTMLInputElement>('[data-f="x"]');
  const fyy = document.querySelector<HTMLInputElement>('[data-f="y"]');
  if (fx) fx.value = String(n.x);
  if (fyy) fyy.value = String(n.y);
  renderStatusAndTable();
});

function renderStatusAndTable() {
  document.querySelector("#status")!.innerHTML = statusHtml();
  document.querySelector("#table")!.innerHTML = tableHtml();
}

const endDrag = () => {
  state.dragging = -1;
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

const side = document.querySelector<HTMLElement>(".sheet")!;

side.addEventListener("change", (e) => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if (t.id === "fy") {
    const v = Number(t.value);
    if (v > 0) state.fy = v;
    renderSide();
    return;
  }
  if (t.dataset.f && state.selNode >= 0) {
    const n = state.doc.nodes[state.selNode];
    if (t.dataset.f === "support") n.support = t.value as Support;
    else {
      const v = Number(t.value);
      if (Number.isFinite(v)) (n as unknown as Record<string, number>)[t.dataset.f] = v;
    }
    markCustom();
    refresh();
  } else if (t.dataset.m && state.selMember >= 0) {
    const v = Number(t.value);
    if (v > 0) (state.doc.members[state.selMember] as unknown as Record<string, number>)[t.dataset.m] = v;
    markCustom();
    refresh();
  }
});

side.addEventListener("click", (e) => {
  const el = e.target as HTMLElement;
  const act = el.closest<HTMLElement>("[data-act]")?.dataset.act;
  if (act === "delnode") deleteSelection();
  if (act === "delmember") deleteSelection();
  const row = el.closest<HTMLElement>("[data-row]");
  if (row) {
    state.selMember = Number(row.dataset.row);
    state.selNode = -1;
    refresh();
  }
});

function deleteSelection() {
  if (state.selNode >= 0) {
    state.doc = removeNode(state.doc, state.selNode);
    state.selNode = -1;
  } else if (state.selMember >= 0) {
    state.doc = removeMember(state.doc, state.selMember);
    state.selMember = -1;
  } else return;
  state.pending = -1;
  markCustom();
  refresh();
}

window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "INPUT" || tag === "SELECT") return;
  if (e.key === "Delete" || e.key === "Backspace") deleteSelection();
  if (e.key === "Escape") {
    state.pending = -1;
    state.selNode = -1;
    state.selMember = -1;
    refresh();
  }
});

let resizeTimer: number | undefined;
window.addEventListener("resize", () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    fitView();
    draw();
  }, 120);
});

fitView();
refresh();
