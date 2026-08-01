# Feasibility Analysis

Quantitative feasibility evidence for the reference operating mode selected by the
[Operating Assumptions Baseline](../architecture/operating-assumptions-baseline.md).

## Documents

| Document | Purpose | Status |
| --- | --- | --- |
| [Feasibility record (FEAS-REC-001)](feasibility-record.md) | **Start here.** Story-level conclusion, findings, escalations, change requests, prerequisite status, audit trail | Proposed |
| [Capture bandwidth and buffer budget (FEAS-BW-001)](capture-bandwidth-and-buffer-budget.md) | Input data rate, active/total frame memory, buffering depth and margin, largest safe configuration, quantified overflow/drop behaviour | Proposed |
| [DMA service and arbitration budget (FEAS-DMA-001)](dma-service-and-arbitration-budget.md) | Sustained/burst DMA rate, bus-utilization budget, arbitration effects, maximum service latency, no-overrun criteria, error/status behaviour | Proposed |
| [Preliminary PPA assumptions and handoff (FEAS-PPA-001)](ppa-validation-assumptions-and-handoff.md) | Timing targets and clock uncertainty, area/power assumptions, SRAM/macro dependencies, flow observation points, risks and fallbacks, external prerequisites | Proposed |

## Reading order

1. **Feasibility record** — the conclusion, and everything a human has to decide.
2. **Capture bandwidth and buffer budget** — the rate and memory arithmetic.
3. **DMA service and arbitration budget** — whether the data can be moved.
4. **Preliminary PPA assumptions and handoff** — what the physical flow must
   later produce, and what it cannot produce yet.

## How to read the numbers

| Class | Meaning |
| --- | --- |
| **DECISION** | Fixed by the operating-assumptions baseline. Change control required. |
| **`[CALC]`** | Reproducible arithmetic over stated inputs. Regenerate to verify. |
| **`[EST]`** | Engineering estimate with **no** measured backing. Must be confirmed before Architecture Freeze. |
| **UNKNOWN** | Not estimable until an external prerequisite is resolved. |

Unit conventions: **storage is binary** (1 KiB = 1024 B), **rates are decimal**
(1 MB/s = 10⁶ B/s). Rounding is **directional** so that rounding can never
manufacture margin — required quantities round up, available capability and margins
round down. The full rules are in
[FEAS-BW-001 §2](capture-bandwidth-and-buffer-budget.md#2-inputs-units-formulas-and-rounding-rules).

## Two things this analysis is not

1. **It is not measurement.** No figure came from synthesis, place-and-route, STA,
   power analysis, RTL simulation, or silicon. No RTL exists yet.
2. **It is not a physical-flow result.** No OpenLane, OpenROAD, or equivalent run
   has been executed, configured, scheduled, or triggered. The prerequisites for
   doing so — repository reference, branch, PDK configuration, and tool access —
   are **all unsatisfied**. See
   [FEAS-PPA-001 §7](ppa-validation-assumptions-and-handoff.md#7-external-prerequisites-for-physical-flow-execution).

## Reproducing the calculations

The workbook is executable. It requires **Node.js 22+ and no dependencies**:

```sh
node --experimental-strip-types tools/feasibility/report.ts
```

This regenerates [`generated/`](generated/) and evaluates 20 feasibility criteria,
exiting non-zero if any regresses. Source: [`tools/feasibility/`](../../tools/feasibility/).

| Generated file | Content |
| --- | --- |
| [`generated/calc-tables.md`](generated/calc-tables.md) | Every derived table, in Markdown |
| [`generated/bandwidth-buffer.csv`](generated/bandwidth-buffer.csv) | Bandwidth and buffer rows with units, formulas, evidence class, affected requirements |
| [`generated/dma-service.csv`](generated/dma-service.csv) | DMA service rows plus the criteria results |
| [`generated/ppa-handoff.csv`](generated/ppa-handoff.csv) | Timing-budget and area rows |

## Headline results

| Result | Value |
| --- | --- |
| Peak input data rate (worst case) | 25.00 MB/s |
| Sustained DMA service requirement | 20.41 MB/s |
| DMA egress capability / headroom | 100.00 MB/s / 4.00× |
| Maximum acceptable service latency | 4.32 µs (216 `clk_core` cycles) |
| Worst-case FIFO occupancy | 37.1 % of usable depth |
| Aggregate bus utilization | 31.0 % of a 40 % budget |
| Active frame memory vs SRAM budget | 600 KiB vs 32 KiB — **18.75× over**, hence limited streaming |
| Largest safe ring buffer | 16 KiB (12.8 lines, 2.7 % of a frame) |
| `clk_core` acceptance floor | 41 MHz — the 50 MHz target has 22 % margin |
| PPA thresholds confirmable by analysis | 1 of 7 confirmed, 1 refined, 5 blocked on the absent physical flow |
| Machine-evaluated criteria | **20 of 20 pass** |
