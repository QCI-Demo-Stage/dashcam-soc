# Feasibility calculation workbook

Executable calculation workbook backing the
[feasibility record (FEAS-REC-001)](../../docs/feasibility/feasibility-record.md).

Every `[CALC]` figure quoted in the feasibility documents is derived here. The
workbook exists so that the analysis is **reproducible and falsifiable** rather
than a set of hand-computed numbers that quietly drift out of agreement with each
other.

## Run it

Requires **Node.js 22 or newer** and **no dependencies**:

```sh
node --experimental-strip-types tools/feasibility/report.ts
```

This regenerates `docs/feasibility/generated/` and evaluates the feasibility
criteria. **It exits non-zero if any criterion fails**, so a change to an input
that breaks a conclusion is caught rather than silently absorbed.

Optional strict type-check (needs `npm install` in this directory):

```sh
cd tools/feasibility && npm install && npm run typecheck
```

## Files

| File | Role |
| --- | --- |
| `inputs.ts` | **Every input.** Each carries its value, unit, evidence class, explanatory note, and the requirement IDs it affects. No derived value belongs here. |
| `model.ts` | **Every derivation.** Each exported value carries the formula that produces it. Any literal is a unit conversion or a stated rounding rule. |
| `report.ts` | Table/CSV generation and the machine-evaluated criteria. |
| `tsconfig.json` | Strict type-check configuration. |

## Design rules

1. **Inputs and derivations are separated.** If a number is in `inputs.ts` it is a
   decision or an assumption someone must own; if it is in `model.ts` it follows
   from arithmetic. This makes "what would change if X were different" answerable.
2. **Rounding is directional.** `req()` rounds required quantities up, `avail()`
   rounds available capability and margins down, `utilPct()` rounds utilization up,
   `reservePct()` rounds reserves down. Rounding can therefore never manufacture
   margin. Rounding is applied for display only; full precision is carried
   internally.
3. **Units are explicit and asymmetric.** Storage is binary (KiB = 1024 B); rates
   are decimal (MB/s = 10⁶ B/s). The asymmetry matches the source baseline and is
   stated rather than left to be inferred.
4. **Worst case means worst case.** Ingress arithmetic uses the *timed-maximum*
   25 MHz pixel clock, not the 24 MHz nominal, and the *conservative* 31-word
   usable FIFO depth, not the optimistic 32.
5. **Negative criteria are first-class.** Three criteria assert that a
   configuration *without* a newly derived requirement breaks. They are the
   evidence that those requirements are load-bearing rather than stylistic, and
   they pass only when the unprotected configuration genuinely fails.

## What this workbook is not

It is **arithmetic over assumptions**, not measurement. No figure it produces came
from synthesis, place-and-route, static timing analysis, power analysis, RTL
simulation, or silicon — and no physical-implementation flow has been run. Figures
carried in from the baseline as unverified engineering estimates (per-KiB SRAM
macro area, area per gate equivalent, clock jitter and skew, sensor data-valid
window) are labelled `[EST]` at their point of definition in `inputs.ts` and remain
unverified here. Arithmetic over an unverified input yields an unverified result,
and the report labels such results accordingly.
