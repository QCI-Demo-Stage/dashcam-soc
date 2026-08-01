# Preliminary PPA Validation Assumptions and Physical-Flow Handoff

| Field | Value |
| --- | --- |
| Document ID | FEAS-PPA-001 |
| Version | 0.1 |
| Status | **Proposed** — analytical handoff only; no approval obtained or implied |
| Story | Demonstrate Video, Memory, DMA, and Preliminary PPA Feasibility (`d02c9a26-2c88-4971-b331-e68b693f2beb`) |
| Task | `69ccc8ee-3fb2-4f68-8828-1ae539359f88` — Define preliminary PPA validation assumptions and handoff |
| Controlled input | [ARCH-OAB-001](../architecture/operating-assumptions-baseline.md), [ARCH-PPA-001](../architecture/ppa-acceptance-thresholds.md) |
| Companions | [FEAS-BW-001](capture-bandwidth-and-buffer-budget.md), [FEAS-DMA-001](dma-service-and-arbitration-budget.md) |
| Generated tables | [`generated/calc-tables.md`](generated/calc-tables.md), [`generated/ppa-handoff.csv`](generated/ppa-handoff.csv) |

## 1. Scope of this document, and what it is not

This is the **analytical handoff** that a later physical-implementation epic will
consume. It defines target clocks and clock-uncertainty assumptions, area and
power estimation assumptions, SRAM/macro dependencies, the observation points
that the physical flow must produce, PPA risks, and performance-reduction
fallback options.

> ### 1.1 Physical-implementation prerequisite — NOT SATISFIED
>
> **No OpenLane, OpenROAD, or any other physical-implementation flow has been
> executed, configured, scheduled, or triggered by this story.** No synthesis, no
> floorplan, no placement, no CTS, no routing, no extraction, no STA, no
> DRC/LVS/antenna/density check, and no power analysis has been run.
>
> Every numeric figure in this document is either a **decision**, a **`[CALC]`**
> derivation, or an **`[EST]`** engineering estimate. **Nothing here is a
> measurement and nothing here may be quoted as a result.**
>
> Physical-flow execution requires the external prerequisites recorded in
> [§7](#7-external-prerequisites-for-physical-flow-execution), **none of which
> has been supplied to this story**. Specifically, no repository URL, branch,
> PDK configuration, or tool access for physical implementation is available. In
> the absence of a connected repository reference, physical-flow execution
> **must not be described, implied, or reported as pending, in progress, or
> assigned**.

### 1.2 Evidence classes used here

| Class | Meaning | Count in this document |
| --- | --- | --- |
| **DECISION** | Fixed by ARCH-OAB-001 / ARCH-PPA-001; change control required | timing targets, thresholds |
| **`[CALC]`** | Reproducible arithmetic over stated inputs | budgets, derived areas, margins |
| **`[EST]`** | Engineering estimate with **no** measured backing | every area figure, every power figure, jitter, skew, per-KiB SRAM area |
| **UNKNOWN** | Not estimable until an external prerequisite is resolved | congestion, achieved frequency, real power, real macro area |

## 2. Preliminary timing targets and clock-uncertainty assumptions

### 2.1 Clock targets

| Clock | Source | Target | Period | Timed at | Class | Requirement |
| --- | --- | --- | --- | --- | --- | --- |
| `clk_core` | external oscillator pin | 50 MHz | 20.00 ns | slow signoff corner | DECISION | REQ-CLK-001, REQ-PPA-001 |
| `clk_pix` | sensor `vid_pclk` pin | 25 MHz | 40.00 ns | timed **above** the 24 MHz nominal | DECISION | REQ-CLK-001, REQ-PPA-001 |
| `clk_aon` | external 32.768 kHz pin | 32.768 kHz | 30,517.58 ns | checked, not optimised | DECISION | REQ-CLK-001 |

All three clocks are **externally supplied**. There is no PLL, DLL, or on-chip
oscillator (REQ-CLK-002), which removes all analog content from the clocking plan
and is a significant simplification of the physical flow: there is no PLL macro to
place, no analog supply to route, no jitter contribution from on-chip clock
generation, and no lock-time sequencing in the reset plan.

### 2.2 Clock-uncertainty budget

`[EST]` inputs, `[CALC]` sum. **No measured jitter or skew data exists.**

| Term | Value | Class | Basis and risk |
| --- | --- | --- | --- |
| External oscillator period jitter | 0.10 ns | `[EST]` | Typical for a packaged crystal oscillator module. **No oscillator has been selected (OI-5)**; if a lower-grade source is used this grows. |
| Post-CTS clock-tree skew allowance | 0.25 ns | `[EST]` | Allowance for a small single-corner design with a few macros. **Unverified** — depends on the CTS engine and the macro clock loads. |
| On-chip variation / derate allowance | 0.15 ns | `[EST]` | Allowance for flat derates where the open flow does not support AOCV/POCV. |
| **Sum of enumerated terms** | **0.50 ns** | `[CALC]` | — |
| **`set_clock_uncertainty` to program** | **0.50 ns** | DECISION | Must be ≥ the sum. Currently exactly equal — see Finding F-PPA-1. |

### 2.3 Period budget after uncertainty

`[CALC]`

| Clock | Period | Uncertainty | Required setup slack | Budget left for logic | Overhead consumed |
| --- | --- | --- | --- | --- | --- |
| `clk_core` | 20.00 ns | 0.50 ns | 1.00 ns (REQ-PPA-001) | **18.50 ns** | 7.5 % |
| `clk_pix` | 40.00 ns | 0.50 ns | 1.00 ns | 38.50 ns | 3.8 % |
| `clk_aon` | 30,517.58 ns | 0.50 ns | — | 30,517.08 ns | 0.1 % |

**Finding F-PPA-1.** The programmed clock uncertainty (0.50 ns) exactly equals the
sum of the enumerated terms, leaving **zero allowance for uncertainty sources not
enumerated** — for example clock-tree skew growing with macro clock pin loading,
or jitter from a cheaper oscillator. Because `clk_core` consumes only 7.5 % of its
period on overhead, raising the programmed uncertainty to **0.75 ns** would still
leave 18.25 ns for logic and would buy real robustness. **Recommended** for the
architecture owner's decision; not applied unilaterally, because it tightens a
constraint the physical-implementation owner will have to meet.

### 2.4 Timing exceptions and constraint structure

The only permitted timing exceptions are the enumerated asynchronous boundaries.
This list is normative input to the SDC and must not be extended by the
implementation flow without a documented waiver:

| Exception | Crossing | Mechanism | SDC treatment |
| --- | --- | --- | --- |
| CDC-1 | `clk_pix` → `clk_core` | async FIFO, gray pointers | `set_clock_groups -asynchronous`; pointer synchronizer paths as false paths |
| CDC-2 | `clk_core` → `clk_pix` | quasi-static config + handshake | asynchronous group; config bus false-pathed, guarded by assertion A8 |
| CDC-3 | `clk_aon` ↔ `clk_core` | pulse/level handshake, 2FF each way | asynchronous group both directions |
| CDC-4 | async pads → `clk_core` | 2FF synchronizers (+ debounce) | false path to the first synchronizer stage |
| RDC-1 | `rst_aon_n` → `rst_core_n` | RDC isolation | analysed by RDC tooling, not by STA |

Additional constraint obligations:

| Obligation | Value | Class |
| --- | --- | --- |
| `set_clock_groups -asynchronous` between all three clocks | mandatory | DECISION (REQ-CLK-001) |
| No combinational logic between synchronizer stages | structural check, assertion A14 | DECISION (REQ-CLK-003) |
| Synchronizer cells identifiable to CDC tooling | naming/attribute convention | DECISION (REQ-CLK-003) |
| Input delay on `vid_data[7:0]`, `vid_href`, `vid_vsync` relative to `vid_pclk` | see §2.5 | `[EST]` |
| Output delay on `uart_tx`, `spi_*`, `i2c_*`, `gpio_out` | to be set from board assumptions | UNKNOWN |

### 2.5 Source-synchronous video port input timing

The video port is the only performance-relevant **input** timing constraint in the
design, and the only one whose budget depends on a component that has not been
selected.

`[CALC]` over an `[EST]` input:

| Quantity | Value | Class |
| --- | --- | --- |
| `vid_pclk` period at the timed maximum | 40.00 ns | DECISION |
| Assumed sensor data-valid window around the sampling edge | 10.00 ns | **`[EST]`, unverified — no sensor selected (OI-4)** |
| Valid window as a fraction of the period | 25.0 % | `[CALC]` |
| On-chip setup + hold budget after clock uncertainty | 9.50 ns | `[CALC]` |
| Feasible against the assumption | **Yes** | `[CALC]` |

**Finding F-PPA-2.** A 9.50 ns on-chip setup+hold budget at 25 MHz is comfortable
for a digital pad plus a 2-flop capture stage, so the video port is **not**
expected to be a timing risk. However, the 10 ns valid-window assumption is
unverified and is the entire basis of that conclusion. If the demonstration board
routes `vid_pclk` and `vid_data` with significantly mismatched trace lengths, or
if the chosen sensor specifies a narrower window, this becomes the design's
tightest input constraint. Resolution depends on **OI-4** (sensor selection) and
is a board-design input, not an RTL or flow question. Recorded as **OI-9**.

## 3. Area and power estimation assumptions

### 3.1 Area

`[EST]` throughout. **The single largest uncertainty in the project.**

| Quantity | Formula | Value | Class |
| --- | --- | --- | --- |
| Logic area at the bottom-up subtotal | 44 kGE × 5 µm²/GE | 0.220 mm² | `[EST]` |
| Logic area at the threshold | 70 kGE × 5 µm²/GE | 0.350 mm² | `[EST]` |
| SRAM macro area | 32 KiB × 0.03 mm²/KiB | **0.960 mm²** | **`[EST]` PLACEHOLDER** |
| **Total core area** | logic threshold + SRAM | **1.310 mm²** | `[CALC]` over `[EST]` |
| Threshold (REQ-PPA-002) | — | 1.500 mm² | DECISION |
| **Margin to threshold** | threshold − total | **0.190 mm² (12.7 %)** | `[CALC]` |
| Implied die area at the 50 % utilization limit | total ÷ 0.50 | 2.620 mm² | `[CALC]` |
| **SRAM share of estimated core area** | 0.960 ÷ 1.310 | **73.3 %** | `[CALC]` |

Estimation assumptions, stated so they can be challenged:

| # | Assumption | Value | Risk if wrong |
| --- | --- | --- | --- |
| E1 | 1 GE = one 2-input NAND equivalent | — | Convention only |
| E2 | Area per GE for a mature open node | 5 µm²/GE `[EST]` | ±2× plausible across nodes; scales logic area linearly |
| E3 | SRAM macro area per KiB | 0.03 mm²/KiB `[EST]` | **Explicitly flagged as a placeholder in ARCH-PPA-001. Dominates the total.** |
| E4 | Bottom-up logic subtotal | 44 kGE `[EST]` | Pre-RTL estimate; the 1.6× margin to the 70 kGE threshold is the allowance |
| E5 | The async CDC FIFO is implemented in flops | ~6 kGE of the 9 kGE VFE estimate | If re-implemented as a dual-port macro, logic area falls but macro count and area rise |
| E6 | No area for DFT, scan, or ATPG structures | 0 | **Not budgeted.** Scan insertion typically adds 5–15 % logic area. See F-PPA-4. |

**Finding F-PPA-3.** SRAM macros account for **73.3 %** of the estimated core area,
and the per-KiB figure driving that is explicitly a placeholder. **The area
threshold cannot be meaningfully assessed until OI-1 is resolved.** The 12.7 %
margin to the 1.500 mm² threshold is therefore not a real margin — it is the
residual of one unverified multiplication. Any statement of the form "the design
fits" is unsupportable today, and this document does not make one.

**Finding F-PPA-4.** No area, timing, or power allowance exists anywhere in the
baseline for **DFT structures** (scan chains, scan-enable routing, ATPG
observability). The project scope excludes DFT/ATE planning, so this may be
deliberate — but if any scan insertion happens in the physical flow it will consume
area and timing budget that has not been reserved. Escalated as **OI-10** so the
architecture owner can either confirm "no DFT in the baseline" explicitly or
reserve budget for it.

### 3.2 Power

`[EST]`, and deliberately weaker than the area estimate.

| Item | Value | Class |
| --- | --- | --- |
| Total estimated power budget, nominal corner, `clk_core` = 50 MHz, Profile B active | ≤ 60 mW | `[EST]` |
| Leakage share | reported, not bounded | — |
| Dynamic/static split | UNKNOWN | — |
| Per-block breakdown | UNKNOWN | — |

**Transparency statement, carried forward from ARCH-PPA-001 §REQ-PPA-004 and
reaffirmed here:** the 60 mW figure is an **engineering budget chosen to bound the
design, not a bottom-up derivation**. A credible derivation requires standard-cell
library power data and SRAM macro power data, neither of which is available. The
budget exists so that a 300 mW result is recognised as a problem and investigated,
not so that a 55 mW result can be reported as a success.

Power estimation assumptions:

| # | Assumption | Consequence |
| --- | --- | --- |
| Q1 | Single core supply, single IO supply; no multi-Vdd, power gating, or retention (REQ-FLW-004) | Removes power-domain complexity from the flow entirely |
| Q2 | No fine-grain clock gating in the baseline; coarse per-block clock enables only (REQ-CLK-004) | Dynamic power will be **higher** than a gated design; this is an accepted trade for flow simplicity |
| Q3 | Switching activity must come from a Profile B simulation (VCD/SAIF), not from default toggle rates | A default-activity power number is not acceptable evidence |
| Q4 | Profile B (decimated, 15 fps) is the intended power-measurement scenario | Profile A/C would report higher dynamic power; the scenario must be stated with any result |

**Finding F-PPA-5.** Q3 creates an ordering dependency that is easy to miss: a
credible power number requires a **working Profile B RTL simulation producing an
activity file** *before* post-route power analysis is meaningful. Power analysis
therefore cannot be the first physical-flow activity, and a power figure produced
without an activity file must be labelled as such.

## 4. SRAM and macro dependencies

| Dependency | Status | Blocks | Open item |
| --- | --- | --- | --- |
| Selected open PDK and standard-cell library | **NOT SELECTED** | every area, timing, and power figure | OI-1 |
| SRAM macro family / compiler | **NOT SELECTED** | area, timing, wait states, power, floorplan | OI-1 |
| SRAM macro area per KiB | **PLACEHOLDER 0.03 mm²/KiB** | 73.3 % of the area estimate | OI-1 |
| SRAM access latency in `clk_core` cycles | **ASSUMED 2 cyc (1 wait state)** | REQ-BUF-005 occupancy limit | **OI-8** (see [FEAS-DMA-001 §7](dma-service-and-arbitration-budget.md#7-sram-wait-state-sensitivity-open-item-oi-1)) |
| SRAM macro aspect ratio and pin placement | UNKNOWN | floorplan, congestion, routability | OI-1 |
| Number of physical macros for 32 KiB | UNKNOWN | congestion, power grid, utilization | OI-1 |
| SRAM timing/power models (Liberty) completeness in the open flow | UNKNOWN | STA and power credibility | OI-1 |
| 50 MHz closure with the selected macros | UNKNOWN | REQ-PPA-001 | OI-2 |

**Finding F-PPA-6.** The macro dependency is not a single unknown but a cluster of
seven, and three of them (**wait states**, **aspect ratio**, **macro count**) feed
requirements outside the area budget — respectively the DMA service model, the
floorplan, and the congestion/utilization limit. Resolving OI-1 should therefore
be treated as a **prerequisite to Architecture Freeze**, not as physical-design
work that can follow it. Whether the number of physical macros required for 32 KiB
is 1, 2, or 8 materially changes the floorplan and the routability risk.

## 5. Required physical-flow observation points

These are the observations the physical-implementation epic must produce so that
this record's predictions become falsifiable. **None exists today.** Each row
names the prediction it tests.

### 5.1 Synthesis

| # | Observation | Tests |
| --- | --- | --- |
| S1 | Total cell area and cell count | Logic area estimate (E2, E4) |
| S2 | Flip-flop count | E5 (whether the CDC FIFO stayed in flops) |
| S3 | Per-hierarchy area breakdown | The per-block estimates in ARCH-PPA-001 §REQ-PPA-002 |
| S4 | Critical-path report per clock | 18.50 ns logic budget (§2.3) |
| S5 | Inferred macro list and count | F-PPA-6 macro-count unknown |
| S6 | Any inferred latch, unintended clock, or combinational loop | Zero expected; each is a defect |
| S7 | Area attributable to scan/DFT if any is inserted | F-PPA-4 / OI-10 |

### 5.2 Floorplan and placement

| # | Observation | Tests |
| --- | --- | --- |
| F1 | Die area, core area, and core utilization | 2.620 mm² implied die area (§3.1) |
| F2 | Macro placement, orientation, and keep-out overhead | Aspect-ratio unknown (F-PPA-6) |
| F3 | Placement utilization at the **first** floorplan iteration | ≤ 50 % limit (REQ-PPA-007) |
| F4 | Pin/pad plan and IO count | Video port + peripherals |
| F5 | Power-grid structure and routing-resource cost | Not budgeted anywhere |

### 5.3 Congestion and routing

| # | Observation | Tests |
| --- | --- | --- |
| R1 | Global-route congestion map and overflow count | Routability with macros in an open flow — the reason for the conservative 50 % utilization limit |
| R2 | Per-layer routing utilization | Whether macro pin access is the bottleneck |
| R3 | Total wirelength and via count | Correlates with dynamic power |
| R4 | Design-rule violation count after detailed route | Zero unresolved shorts/opens (REQ-PPA-007) |
| R5 | Congestion hotspots relative to macro boundaries | F-PPA-6 |

### 5.4 Timing

| # | Observation | Tests |
| --- | --- | --- |
| T1 | Post-route WNS and TNS **per clock, per corner** | 50 MHz with ≥ 1.00 ns slack (REQ-PPA-001) |
| T2 | Achieved clock-tree skew and insertion delay | 0.25 ns skew allowance (§2.2) |
| T3 | Hold-violation count per corner | Zero unwaived (REQ-PPA-001) |
| T4 | The complete list of applied timing exceptions | Must match §2.4 exactly; any extra exception is a finding |
| T5 | Input-timing check on the video port | 9.50 ns budget (§2.5, F-PPA-2) |
| T6 | Maximum achievable `clk_core` frequency | 22 % margin claim over the 41 MHz acceptance floor |

### 5.5 Power

| # | Observation | Tests |
| --- | --- | --- |
| P1 | Total power with **Profile B activity from simulation** (VCD/SAIF) | 60 mW budget (§3.2) |
| P2 | Internal / switching / leakage split | Currently UNKNOWN |
| P3 | Per-block power breakdown | Identifies whether SRAM or logic dominates |
| P4 | Power with Profile A/C activity for comparison | Q4 — scenario dependence |
| P5 | Explicit statement of the activity source for every power number | F-PPA-5 |

### 5.6 Physical verification

| # | Observation | Tests |
| --- | --- | --- |
| V1 | DRC result and full waiver list | Clean, documented waivers only (REQ-PPA-006) |
| V2 | LVS result | Clean, **waiver-free** (REQ-PPA-006) |
| V3 | Antenna check result | Clean, documented waivers only |
| V4 | Density / metal-fill compliance | Within PDK rules |
| V5 | IR-drop and EM results where the flow supports them | Reported even if unbounded |
| V6 | Tool versions, container digest, and full configuration | Reproducibility (REQ-PPA-007) |

### 5.7 Cross-cutting

| # | Observation | Tests |
| --- | --- | --- |
| X1 | Lint report | Zero errors; warnings triaged |
| X2 | CDC/RDC report with every waiver mapped to §2.4 | Zero unwaived (REQ-PPA-007) |
| X3 | Complete, re-runnable script and configuration archive | REQ-PPA-007 reproducibility |

## 6. PPA risks and performance-reduction fallback options

### 6.1 Risk register

| ID | Risk | Likelihood | Impact | Leading indicator | Mitigation / fallback |
| --- | --- | --- | --- | --- | --- |
| **PR-1** | SRAM macro area far exceeds the 0.03 mm²/KiB placeholder | **Unknown — unbounded** | Area threshold breached; 73.3 % of the estimate is this term | First macro datasheet review (OI-1) | Lever L1 (reduce ring), then L6 (reduce total SRAM) |
| **PR-2** | SRAM needs > 1 wait state | Medium | REQ-BUF-005 occupancy limit breached at 2 WS; aggregate budget breached at 41.5 % | Macro datasheet (OI-1/OI-8) | Lever L4, or raise both occupancy limits via change request |
| **PR-3** | `clk_core` fails to close at 50 MHz with macros | Medium | REQ-PPA-001 missed | First post-synthesis critical path (S4) | Lever L2 — but **only down to 41 MHz** (acceptance floor), not to 25 MHz |
| **PR-4** | Congestion/routability failure around macros | Medium | Route failure or utilization overrun | Global-route congestion (R1) | Lower utilization target; split macros; Lever L1 |
| **PR-5** | Power exceeds 60 mW | Unknown | Threshold missed | First power run with real activity (P1) | Enable coarse clock enables; revisit Q2 clock-gating exclusion via change request; Lever L2 |
| **PR-6** | Power number produced without a real activity file | Medium | **Misleading evidence**, worse than no number | Absence of a VCD/SAIF reference in the report (P5) | Reject the number; require Q3 compliance |
| **PR-7** | Clock uncertainty underestimated | Medium | Late timing failure after CTS | Achieved skew vs 0.25 ns allowance (T2) | Adopt F-PPA-1 recommendation (0.75 ns) pre-emptively |
| **PR-8** | DFT/scan insertion consumes unbudgeted area and timing | Unknown | Silent area/timing overrun | Scan area in the synthesis report (S7) | Resolve OI-10 before the flow runs |
| **PR-9** | Open-flow SRAM Liberty models incomplete, making STA or power non-credible | Medium | Signoff evidence not trustworthy | Model review during OI-1 | Document as a limitation; do not claim signoff quality |
| **PR-10** | Extra timing exceptions added during closure to hide real violations | Medium | **Silent loss of design integrity** | Exception list (T4) differs from §2.4 | Every added exception requires written justification and architecture-owner approval |

PR-6 and PR-10 are **process** risks rather than technical ones. They are listed
deliberately because both produce a *passing* report that is not true, which is
more dangerous than a failing report.

### 6.2 Performance-reduction fallback levers, in priority order

Each lever's consequence is quantified so that the cost of using it is visible
before it is used. **Applying a lever is a human decision** (ARCH-PPA-001 §3).

| # | Lever | Quantified consequence | Cost |
| --- | --- | --- | --- |
| **L1** | `RING_BYTES` 16 KiB → 8 KiB → 4 KiB | Ring elasticity 655.36 → 327.68 → 163.84 µs at peak; 28.43 → 14.21 → 7.10 ms in Profile B; `[EST]` macro area 0.480 → 0.240 → 0.120 mm² | Low down to 8 KiB. At 4 KiB the Profile A slice falls to 3.2 lines, weakening the full-rate demonstration. **Does not relax the FIFO deadline.** |
| **L2** | `clk_core` 50 MHz → 41 MHz | Video-DMA occupancy 20.5 % → 24.9 % (at the REQ-BUF-005 limit); FIFO occupancy 37.1 % → 42.4 %; aggregate bus utilization 31.0 % → 35.6 % | Low. **41 MHz is the acceptance floor — do not go below it without a change request.** Going to 25 MHz breaks two acceptance limits (F-DMA-4). |
| **L3** | Enable horizontal decimation (H ÷ 2) | Peak FIFO ingress 25.00 → 12.50 MB/s; FIFO deadline doubles; effective resolution halves horizontally | Medium — changes the captured image, so it alters the demonstration rather than only the implementation. |
| **L4** | Reduce `vid_pclk` below 25 MHz | Peak ingress falls proportionally; deadline grows proportionally; frame rate falls | Medium — the sensor must support it, and frame rate is a visible characteristic. |
| **L5** | Deepen `VFE_FIFO_DEPTH` 32 → 64 words | Starvation tolerance 4.96 → 10.08 µs (63 usable words) | Adds ~6 kGE `[EST]` of flops **or** converts the FIFO to a macro, which changes the macro count (F-PPA-6). Trades area for latency tolerance — the wrong direction if the problem is area. |
| **L6** | Reduce total on-chip SRAM below 32 KiB | Requires reducing the 8 KiB reserve or the descriptor/scratch allocation | **High** — the reserve exists to absorb later discoveries, and the budget already has zero slack (F-BW-3). Change control required (D-006). |
| **L7** | Reduce peripheral count | Frees logic area only, not macro area | Medium — removes demonstration capability; macro area is the actual problem in PR-1. |

**Ordering rationale.** L1 and L2 are first because they are pure implementation
trades that do not change what the chip demonstrates. L3 and L4 change the
demonstrated behaviour. L5 makes the dominant risk (area) worse. L6 and L7 remove
project capability. **Against PR-1 specifically — the highest-impact risk — only
L1 and L6 act on macro area at all**, which is why L1's headroom matters so much.

### 6.3 Explicitly not a fallback

| Not permitted as a fallback | Why |
| --- | --- |
| Relaxing a threshold without a change request | ARCH-PPA-001 §3: record the gap, apply levers, escalate. Threshold relaxation is a human decision, never an automated one. |
| Adding timing exceptions to close timing | PR-10. Exceptions are limited to §2.4. |
| Reporting a power number without a stated activity source | PR-6, Q3. |
| Reducing the 8 KiB SRAM reserve informally | F-BW-3: the budget has zero slack; the reserve is the only contingency left. |
| Claiming continuous full-rate silicon capture | REQ-BUF-006 — not achievable and not claimed. |

## 7. External prerequisites for physical-flow execution

### 7.1 Prerequisite register — ALL ITEMS UNSATISFIED

The following must be supplied by a human owner before **any** physical-flow
execution can be configured, let alone run. **None has been supplied to this
story.**

| # | Prerequisite | Status | Consequence while unsatisfied |
| --- | --- | --- | --- |
| PQ-1 | Repository URL for the physical-implementation flow | **NOT SUPPLIED** | No flow can be configured, cloned, or referenced |
| PQ-2 | Branch / commit / tag to implement | **NOT SUPPLIED** | No reproducible input revision exists |
| PQ-3 | RTL source to implement | **DOES NOT EXIST** | No RTL has been written; the project is in Phase 1 (architecture baseline) |
| PQ-4 | Selected open PDK and version | **NOT SELECTED (OI-1)** | No area, timing, or power figure can be produced |
| PQ-5 | Standard-cell library and corner definitions | **NOT SELECTED (OI-1)** | No STA corners can be defined |
| PQ-6 | SRAM macro family / compiler and its Liberty, LEF, GDS views | **NOT SELECTED (OI-1)** | No macro can be placed; PR-9 unassessable |
| PQ-7 | OpenLane / OpenROAD configuration (flow version, container digest, config file) | **NOT SUPPLIED** | No reproducible flow definition |
| PQ-8 | Tool access and compute/storage environment | **NOT SUPPLIED / NOT VERIFIED** | No execution capability |
| PQ-9 | SDC constraint file derived from §2 | **NOT WRITTEN** | Depends on PQ-3 and PQ-5 |
| PQ-10 | Profile B activity file (VCD/SAIF) for power analysis | **DOES NOT EXIST** | Q3; power analysis not meaningful (F-PPA-5) |
| PQ-11 | Named, confirmed owner with access to PQ-1, PQ-7 and PQ-8 | **NOT CONFIRMED** | See §7.2 |

### 7.2 Assignment status — recorded factually, not asserted

The story description names an individual (referred to there as "Tobias") as the
intended owner of OpenLane/OpenROAD execution. To keep this record accurate:

- This story has **not** confirmed that assignment with any person or system, has
  not contacted anyone, and has not created, scheduled, or triggered any task.
- No approval, acceptance, or acknowledgement by that individual is claimed or
  implied.
- Because **PQ-1 (repository reference) is absent**, the assignment is **not
  actionable**, and this record must not be read as indicating that physical-flow
  work is assigned, pending, in progress, or scheduled.
- Recording an intended owner is not the same as making an assignment. Making the
  assignment is a **human action** that requires the prerequisites above.

### 7.3 What this story did and did not do

| Activity | Status |
| --- | --- |
| Define preliminary timing targets and clock-uncertainty assumptions | **Done** (§2) |
| Define area/power estimation assumptions and their risks | **Done** (§3) |
| Identify SRAM/macro dependencies | **Done** (§4) |
| Define required physical-flow observation points | **Done** (§5) |
| Identify PPA risks and fallback levers | **Done** (§6) |
| Record the external prerequisite for physical execution | **Done** (§7) |
| Run synthesis, place-and-route, STA, DRC/LVS, or power analysis | **NOT DONE — prerequisites absent** |
| Configure, schedule, or trigger an OpenLane/OpenROAD run | **NOT DONE — prerequisites absent** |
| Select a PDK, cell library, or SRAM macro | **NOT DONE — human decision (OI-1)** |
| Assign work to any individual | **NOT DONE — human action** |

## 8. Confirmation status of the existing PPA thresholds

What this feasibility record can and cannot confirm about ARCH-PPA-001:

| Threshold | Class | Feasibility-record verdict |
| --- | --- | --- |
| REQ-PPA-001 timing (50 MHz, ≥ 1.0 ns slack) | Target | **Not confirmable** — needs STA (OI-2). The *period budget* is shown to be workable (18.50 ns for logic) and the 50 MHz target is confirmed as *justified by the service model* (22 % margin over the 41 MHz acceptance floor). |
| REQ-PPA-002 area (≤ 70 kGE, ≤ 1.5 mm²) | `[EST]` | **Not confirmable** — 73.3 % of the estimate rests on a placeholder (F-PPA-3, OI-1). Arithmetic is confirmed self-consistent; the inputs are not. |
| REQ-PPA-003 memory (≤ 32 KiB, ≤ 16 KiB ring) | Fixed | **Confirmed** — allocation closes exactly, and 16 KiB is confirmed as the largest safe ring. Zero slack (F-BW-3). |
| REQ-PPA-004 power (≤ 60 mW) | `[EST]` | **Not confirmable** — no library power data. Method requirements strengthened (Q3, F-PPA-5). |
| REQ-PPA-005 throughput | `[CALC]` | **Confirmed and refined** — see [FEAS-DMA-001 §11](dma-service-and-arbitration-budget.md#11-conclusion). Sustained requirement revised 19.6 → 20.41 MB/s; FIFO deadline revised 5.33 → 4.96 µs. |
| REQ-PPA-006 physical verification | Fixed | **Not confirmable** — needs flow execution. Observation points defined (§5.6). |
| REQ-PPA-007 robustness (≤ 50 % utilization) | `[EST]` | **Not confirmable** — needs a floorplan. Implied die area computed (2.620 mm²). Process risks PR-10 added. |

**Net.** Of the seven PPA thresholds, exactly **one (REQ-PPA-003) is confirmable
by analysis alone**, one (REQ-PPA-005) is confirmed and refined, and **five require
the physical flow whose prerequisites are absent.** That distribution is the
honest state of PPA feasibility for this project today, and it is the reason this
document is a handoff rather than a result.
