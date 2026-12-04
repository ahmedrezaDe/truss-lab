# Truss Lab

**Live app:** [truss-lab.vercel.app](https://truss-lab.vercel.app)

**Draw a 2D truss in the browser and see every member force, support reaction and deflection.** Place joints, connect them with members, set supports and loads, and the solver updates as you drag. Tension is drawn in cyan, compression in coral, and line weight shows how hard each member works.

## The problem

A truss carries load only through axial forces in its members, so the first question for any frame, bridge or roof is which members pull, which push, and by how much. Solving it by hand with the method of joints is fine for a triangle and tedious for a bridge. I wanted a tool where I could change a geometry and watch the force flow change, and where the numbers come from the same stiffness method that structural software uses.

## What it does

- **Direct stiffness solver** for pin-jointed 2D trusses: assembles the global stiffness matrix, solves for joint displacements, then recovers member forces and support reactions
- **Drawing tools**: add joints, connect members, drag joints (snapped to 0.25 m), edit coordinates, supports (pin or roller in either direction), loads and each member's E and area
- **Readable results**: forces on the members, reactions at the supports, an exaggerated deflected shape with an adjustable scale, and a member schedule with stress and utilisation against a yield strength you choose
- **Checks the model**: reports mechanisms and unrestrained structures with a plain explanation, and shows whether the truss is statically determinate or indeterminate (m + r − 2j)
- Six examples: a simple triangle, Warren bridge, Pratt truss, wall bracket, a braced square (indeterminate) and a square with no brace (a mechanism)

## The method

For a bar from joint a to b with length L, direction cosines c and s, and axial stiffness EA, the contribution to the global stiffness matrix is

```
k = EA/L · [  c²   cs  −c²  −cs ]
           [  cs   s²  −cs  −s² ]
           [ −c²  −cs   c²   cs ]
           [ −cs  −s²   cs   s² ]
```

After assembly I partition the degrees of freedom into free and supported, solve `K_ff · u_f = F_f` by Gaussian elimination with partial pivoting, and get the reactions from `K · u − F` at the supported degrees of freedom. The force in each member is `N = EA/L · (extension)`, positive in tension.

A singular `K_ff` means part of the structure can move without stretching a member, which the app reports as unstable.

## Tests

24 unit tests, with expected values worked out by hand:

- a symmetric triangle: reactions of 5 kN each, legs at 5√2 kN in compression, base at 5 kN in tension
- a right-angle bracket: member forces of 16 kN (compression) and 20 kN (tension), and the joint deflection checked against the unit-load method (Σ N·n·L / EA)
- a single bar's extension against PL/EA
- a Warren truss: chord forces from the method of sections, symmetry, global equilibrium and linearity in the load
- a braced square: one degree of indeterminacy, equilibrium still satisfied
- error cases: mechanism, too few supports, zero-length and self-connected members

```bash
npm install
npm test        # run the tests
npm run dev     # start locally
npm run build   # type-check and build
```

## Tech

TypeScript, Vite and Vitest. No UI, maths or chart libraries: the linear solver and the SVG drawing are written from scratch.

```
src/
  solver/truss.ts        stiffness method, linear solver
  solver/truss.test.ts   tests
  model.ts               editable model, conversion to solver units
  presets.ts             example trusses
  main.ts                drawing editor and results
```

## Limitations

- Linear elastic and small displacements: the deflected shape is exaggerated for display, and large-displacement effects are not modelled.
- Members are pin-ended bars. There is no buckling check, so a slender member in compression can fail below its yield stress.
- Self-weight, temperature loads and support settlement are not included.
