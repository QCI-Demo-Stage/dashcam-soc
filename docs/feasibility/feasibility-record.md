# Feasibility Record — Video, Memory, DMA, and Preliminary PPA

| Field | Value |
| --- | --- |
| Document ID | FEAS-REC-001 |
| Version | 0.1 |
| Status | **Proposed** — no approval obtained or implied |
| Story | Demonstrate Video, Memory, DMA, and Preliminary PPA Feasibility (`d02c9a26-2c88-4971-b331-e68b693f2beb`) |
| Epic | Project Governance, Requirements, and Architecture Freeze |
| Controlled input | [Operating Assumptions Baseline (ARCH-OAB-001)](../architecture/operating-assumptions-baseline.md) |
| Controlled output to | Architecture Freeze gate; microarchitecture, verification-planning, and physical-flow epics |

## 1. Purpose

This record is the **quantitative feasibility evidence** that the reference
operating mode selected by ARCH-OAB-001 can operate **without external memory**.
It is the story-level entry point; the detailed work is in three task documents:

| Task | Document | Covers |
| --- | --- | --- |
| `81d99807` Calculate capture bandwidth and on-chip buffer capacity | [FEAS-BW-001](capture-bandwidth-and-buffer-budget.md) | Input data rate, active/total frame memory, buffering depth and margin, largest safe configuration, overflow/drop behaviour |
| `de7df692` Model DMA service budget and arbitration margin | [FEAS-DMA-001](dma-service-and-arbitration-budget.md) | Sustained/burst DMA rate, bus-utilization budget, memory-access assumptions, arbitration, maximum service latency, no-overrun criteria, error/status behaviour |
| `69ccc8ee` Define preliminary PPA validation assumptions and handoff | [FEAS-PPA-001](ppa-validation-assumptions-and-handoff.md) | Timing targets and clock uncertainty, area/power assumptions, SRAM/macro dependencies, flow observation points, risks and fallbacks, external prerequisites |

Supporting artifacts:

| Artifact | Role |
| --- | --- |
| [`tools/feasibility/`](../../tools/feasibility/) | **Executable calculation workbook** (TypeScript). Every `[CALC]` figure is derived here, and 20 feasibility criteria are machine-evaluated. |
| [`generated/calc-tables.md`](generated/calc-tables.md) | All derived tables, regenerated from the workbook |
| [`generated/*.csv`](generated/) | Machine-readable workbook rows with units, formulas, evidence class, and affected requirement IDs |

### 1.1 Task execution order

The task metadata declares that `81d99807` (bandwidth) **depends on** `de7df692`
(DMA service), which inverts the apparent data flow. That direction is correct and
was honoured: the *largest safe buffering configuration* and the *drain-request
threshold* in FEAS-BW-001 §7 are constrained by the DMA service model, not the
reverse. The three tasks were executed as one iterative unit — geometry and rate
arithmetic first, then the service model, then the service model's occupancy limit
fed back to bound the buffer configuration.

## 2. Evidence and approval status

These statements are deliberate and must not be removed on review.

1. **Nothing here is approved.** No Architecture Freeze gate approval, Change
   Control Board decision, or named reviewer approval has been obtained or is
   implied. Approval is a human gate action.
2. **Nothing here is a measurement.** No figure was obtained from synthesis,
   place-and-route, static timing analysis, power analysis, RTL simulation, or
   silicon. **No RTL exists yet.**
3. **No physical-implementation flow has been run.** No OpenLane, OpenROAD, or
   equivalent execution has been performed, configured, scheduled, or triggered.
   See [§5](#5-physical-flow-prerequisite-status) — this is a hard constraint on
   how this record may be read.
4. **Evidence classes are labelled throughout.** `[CALC]` = reproducible
   arithmetic; `[EST]` = engineering estimate with no measured backing; DECISION =
   fixed by the baseline; UNKNOWN = not estimable until a prerequisite resolves.
5. **`REQ-*` identifiers are provisional.** The SRS baseline is not present in this
   repository. All requirement IDs are provisional allocations that must be merged
   into and renumbered against the SRS before Architecture Freeze (**OI-3**).
6. **Items needing human judgement are escalated, not resolved.** See
   [§6](#6-findings-requiring-human-decision).

## 3. Feasibility conclusion

**Within the stated assumptions, and conditional on the two proposed bus
requirements being adopted, the selected reference mode is feasible without
external memory.** The margins are large where they matter and the binding
constraints are identified.

| Question | Answer | Evidence |
| --- | --- | --- |
| Can the mode operate without external memory? | **Yes** | A full frame is 18.75× the SRAM budget, so limited streaming is mandatory — and it works |
| Input data rate (worst case) | 25.00 MB/s peak, 20.41 MB/s line average, 19.21 MB/s frame average | FEAS-BW-001 §4 |
| Active frame memory | 614,400 B (600 KiB) | FEAS-BW-001 §3 |
| Total frame memory at pin rate | 799,680 B; payload efficiency 76.9 % | FEAS-BW-001 §3 |
| Buffering depth | 124 B FIFO (worst-case usable) + 16,384 B ring = 12.8 lines, 2.7 % of a frame | FEAS-BW-001 §6 |
| Largest safe buffering configuration | 16 KiB ring, 32-word FIFO, 4-word drain threshold | FEAS-BW-001 §7 |
| Minimum sustained DMA service rate | 20.41 MB/s | FEAS-DMA-001 §3.1 |
| Minimum burst DMA service rate | 25.00 MB/s | FEAS-DMA-001 §3.1 |
| DMA egress capability / headroom | 100.00 MB/s / **4.00×** | FEAS-DMA-001 §3 |
| Maximum acceptable service latency | **4.32 µs** (216 `clk_core` cycles at 50 MHz) | FEAS-DMA-001 §5.2 |
| Arbitration margin | 3.12 µs deadline margin = **2.6×** the budgeted latency; worst-case FIFO occupancy 37.1 % | FEAS-DMA-001 §5 |
| Bus-utilization budget | 20.5 % video DMA (line average); **31.0 %** aggregate of a 40 % budget | FEAS-DMA-001 §6 |
| Overflow behaviour | Frame-granular drop, sticky status, saturating counters, interrupt, automatic resync; drop-newest ring | FEAS-BW-001 §8 |
| Is the 50 MHz `clk_core` target justified? | **Yes** — 22 % margin over the derived 41 MHz acceptance floor | FEAS-DMA-001 §6.1 |
| Preliminary PPA constraints defined? | **Yes** — timing, uncertainty, area, power, observation points, risks, fallbacks | FEAS-PPA-001 |
| PPA thresholds confirmable by analysis? | **1 of 7 confirmed, 1 refined, 5 require the absent physical flow** | FEAS-PPA-001 §8 |
| Physical-flow validation plan defined? | **Yes** — 37 observation points across 7 flow stages | FEAS-PPA-001 §5 |
| Physical flow executed? | **No — prerequisites absent** | §5 |

Machine-evaluated criteria: **20 of 20 pass**, including three *negative* criteria
that require the unprotected configurations to fail. Re-run with:

```sh
node --experimental-strip-types tools/feasibility/report.ts
```

The command exits non-zero if any criterion regresses, so the analysis cannot rot
silently as inputs change.

## 4. Findings

| ID | Finding | Effect |
| --- | --- | --- |
| **F-BW-1** | The published 18.43 MB/s "ingress rate" is the *nominal frame average*. It understates the sustained service requirement by 6.3 % versus the worst-case line average of 20.41 MB/s. | Sustained DMA requirement revised upward. Arithmetic in the baseline is correct; the *quantity* was the wrong one for service sizing. |
| **F-BW-2** | The published 5.33 µs FIFO drain deadline assumes the nominal 24 MHz pclk and an optimistic 32-word usable depth. At the timed 25 MHz and a conservative 31-word depth it is **4.96 µs — 7 % tighter**. | Deadline revised downward. Design still passes with 2.6× margin. |
| **F-BW-3** | The 32 KiB SRAM budget has **zero slack** once the mandated 8 KiB reserve is honoured. | Any later on-chip memory consumer has no home. New open item **OI-7**. |
| **F-DMA-1** | A single 64-cycle slave stall does not by itself overflow the FIFO, but it consumes the entire 50-cycle jitter allowance. | Motivates REQ-BUS-007 accurately, without overstating the failure. |
| **F-DMA-2** | Losing arbiter grant retention is a **margin** failure, not a throughput failure: headroom 4.00× → 1.14×, occupancy 20.5 % → 71.5 %. | Motivates REQ-BUS-008. |
| **F-DMA-3** | Losing **both** proposed bus requirements is a hard throughput failure: egress 2.98 MB/s against a 25.00 MB/s requirement (8.4× deficit). | No buffer size recovers from this. |
| **F-DMA-4** | ADR-0002's 25 MHz "minimum functional" `clk_core` is confirmed functional (true floor 14 MHz) but **not acceptable**: at 25 MHz FIFO occupancy is 61.3 % (limit 50 %) and aggregate bus utilization is 52.0 % (limit 40 %). The acceptance floor is **41 MHz**. | 25 MHz must be documented as a degraded fallback, not an equal operating point. |
| **F-DMA-5** | REQ-BUF-005's ≤ 25 % occupancy limit is met **only with a 1-wait-state SRAM**. At 2 wait states occupancy is 30.7 % and aggregate utilization is 41.5 %, breaching two limits. | Occupancy limit is an unwritten constraint on macro selection. New open item **OI-8**. |
| **F-PPA-1** | Programmed clock uncertainty (0.50 ns) exactly equals the sum of enumerated terms — zero allowance for unenumerated sources. Raising it to 0.75 ns costs little (`clk_core` overhead is only 7.5 % of period). | Recommendation for the architecture owner. |
| **F-PPA-2** | The video port has a comfortable 9.50 ns on-chip budget, but that rests entirely on an unverified 10 ns sensor valid-window assumption. | New open item **OI-9** (board/sensor input). |
| **F-PPA-3** | SRAM macros are **73.3 %** of the estimated core area, driven by a figure explicitly labelled a placeholder. | **The area threshold is not assessable today.** No "the design fits" claim is made. |
| **F-PPA-4** | No area, timing, or power allowance exists anywhere for **DFT/scan** structures. | New open item **OI-10**. |
| **F-PPA-5** | A credible power number requires a Profile B activity file, which requires working RTL simulation. Power analysis cannot be an early flow activity. | Ordering constraint on the physical-flow epic. |
| **F-PPA-6** | The macro dependency is a cluster of seven unknowns; three of them (wait states, aspect ratio, macro count) feed requirements **outside** the area budget. | OI-1 should be a prerequisite **to** Architecture Freeze, not work that follows it. |

### 4.1 Structural result worth carrying forward

**Peak FIFO ingress = `vid_pclk ÷ hDec`.** Vertical and frame decimation discard
whole lines and frames, so they reduce the *sustained* rate but leave the *peak*
untouched. Profile B runs at 0.576 MB/s sustained yet still presents 6.00 MB/s peak
to the FIFO.

Consequence: **decimation is not a valid mitigation for a FIFO overflow problem
unless it is horizontal decimation.** The FIFO and the service deadline must be
sized for the worst *peak* across all profiles (25.00 MB/s), never for the worst
sustained rate. This is recorded because it is easy to get wrong when reasoning
from average bandwidth.

## 5. Physical-flow prerequisite status

> **No physical-implementation flow has been executed, configured, scheduled, or
> triggered by this story.**

| Prerequisite | Status |
| --- | --- |
| Repository URL for physical implementation | **NOT SUPPLIED** |
| Branch / commit / tag | **NOT SUPPLIED** |
| RTL source | **DOES NOT EXIST** (project is in Phase 1) |
| Open PDK, cell library, SRAM macro | **NOT SELECTED** (OI-1) |
| OpenLane / OpenROAD configuration | **NOT SUPPLIED** |
| Tool access and compute environment | **NOT SUPPLIED / NOT VERIFIED** |
| Confirmed owner with that access | **NOT CONFIRMED** |

The full register is [FEAS-PPA-001 §7](ppa-validation-assumptions-and-handoff.md#7-external-prerequisites-for-physical-flow-execution).

**On the named owner.** The story description names an individual (referred to
there as "Tobias") as the intended owner of OpenLane/OpenROAD execution. This
story has not contacted anyone, has not confirmed that assignment, and has not
created or scheduled any task. Because the repository reference is absent, the
assignment is **not actionable**, and nothing in this repository may be read as
indicating that physical-flow work is assigned, pending, in progress, or
scheduled. Recording an intended owner is not the same as making an assignment.

## 6. Findings requiring human decision

Escalated rather than resolved, because each requires architecture-owner judgement
or trades one requirement against another.

### 6.1 New open items

| Open item | Description | Owner | Needed by | Source |
| --- | --- | --- | --- | --- |
| **OI-7** | Accept or resolve the **zero slack** in the 32 KiB SRAM budget: confirm that no further on-chip memory consumer will appear, or reallocate. | Architecture owner | Microarchitecture planning | F-BW-3 |
| **OI-8** | Decide how to reconcile REQ-BUF-005's ≤ 25 % occupancy limit with SRAM wait states: require a 1-wait-state macro, or raise both REQ-BUF-005 and REQ-DMA-006 via change request, or reduce the payload rate. | Architecture owner + physical design lead | Architecture Freeze | F-DMA-5 |
| **OI-9** | Confirm the sensor data-valid window and board trace-matching for the video port, or accept the 10 ns assumption as a board-design constraint. | System lead | Architecture Freeze | F-PPA-2 |
| **OI-10** | Confirm explicitly that **no DFT/scan** is in the baseline, or reserve area/timing/power budget for it. | Architecture owner | Architecture Freeze | F-PPA-4 |

These are additions to OI-1 … OI-6 in
[ARCH-OAB-001 §2](../architecture/operating-assumptions-baseline.md#2-status-evidence-class-and-open-items-transparency-statement)
and must be merged into that table at Architecture Freeze.

### 6.2 Proposed change requests against the baseline

ARCH-OAB-001 §6 states that a downstream document contradicting the baseline is
defective, and that the correct response is to fix the downstream document **or
raise a change request**. Three findings revise baseline figures, so they are
raised here as change requests rather than left as silent contradictions. **None is
approved.**

| CR | Against | Change | Justification | Impact |
| --- | --- | --- | --- | --- |
| **CR-F-001** | ARCH-OAB-001 §3.1 "Ingress rate 18.432 MB/s average, 24 MB/s peak"; ADR-0001 §6 | Restate as: peak **25.00 MB/s** at the timed-maximum pclk; sustained service requirement **20.41 MB/s** (worst-case line average). Retain 18.43 MB/s explicitly labelled as the *nominal frame average*. | F-BW-1: the published figure is the wrong quantity for service sizing and understates it by 6.3 %. | Documentation only. All margins remain positive; the design is unaffected. |
| **CR-F-002** | ADR-0001 §6 and REQ-BUF-005 "5.33 µs drain deadline" | Restate the deadline as **4.96 µs** (absolute) / **4.32 µs** (from the drain-request threshold), derived at the timed-maximum pclk and the conservative 31-word usable FIFO depth. | F-BW-2: the published figure spends 7 % of margin that does not exist. | Documentation only. Design still passes with 2.6× margin. |
| **CR-F-003** | ADR-0002 §6.1/§6.4 "`clk_core` 25 MHz minimum functional" | Split into **functional floor 14 MHz** and **acceptance floor 41 MHz**, and label 25 MHz a *degraded fallback* with its two breached limits stated. | F-DMA-4: 25 MHz breaches the FIFO-occupancy and aggregate-bus-utilization limits. | Documentation plus a constraint on fallback lever L2. Reduces the usable fallback range. |

Two further items are **new requirements**, not changes to existing ones, but they
place obligations on blocks other than the DMA and therefore need explicit
architecture-owner adoption:

| Proposed requirement | Obligation | Review priority |
| --- | --- | --- |
| **REQ-BUS-007** | Every Wishbone slave shall ACK within 4 `clk_core` cycles in normal operation; cross-domain and external-interface operations shall be **posted**, never blocking. The 64-cycle timeout stays an error backstop, not a service bound. | **Highest** — this is a new obligation on *every* slave, notably the AON watchdog shadow, UART, I2C, and SPI. Without it a single blocking watchdog access could stall the bus for ~61 µs against a 4.96 µs tolerance. |
| **REQ-BUS-008** | The arbiter shall retain the grant while `CYC` is asserted; the DMA shall drain in uninterrupted runs capped at 32 words. | Medium — **clarifies an assumption already implicit** in ADR-0002 §3.1's 1.28 µs derivation. |

### 6.3 Recommendations offered, not applied

| Recommendation | Rationale | Why not applied here |
| --- | --- | --- |
| Raise `set_clock_uncertainty` from 0.50 ns to 0.75 ns | Zero allowance for unenumerated uncertainty; costs 1.25 % of the period | Tightens a constraint the physical-implementation owner must meet — their decision |
| Treat OI-1 (PDK/macro selection) as a prerequisite **to** Architecture Freeze | Three of its seven unknowns feed non-area requirements | Changes gate criteria — governance decision |
| Adopt REQ-OBS-001…003 (high-water-mark, grant-latency, busy-cycle registers) | Six pass/fail criteria have **no silicon evidence path** without them | Adds registers to two blocks — architecture-owner decision |

## 7. Unresolved external references

Recorded for auditability rather than silently ignored.

| Reference | Where it appears | Status |
| --- | --- | --- |
| Task `315010a5-090e-4e10-a5a3-650ba42f2432` | Declared dependency of task `de7df692` | **Not resolvable** to any artifact in this repository. Not in this story's task set and not identifiable from repository contents. FEAS-DMA-001 was written from ARCH-OAB-001 and ADR-0002 instead; if `315010a5` produced constraints not in those documents, the DMA model must be re-checked against them. |
| SRS baseline | Cited by every `REQ-*` identifier | **Not present in this repository** (OI-3). All requirement IDs are provisional. |
| Prior scope/governance package | Referenced by ARCH-OAB-001 §2 item 4 | **Not present in this repository.** |
| `main` branch | Declared base branch for this work | **Does not exist on the remote.** This work is therefore based on `claude/reference-soc-operating-assumptions`, the only branch present, which carries the operating-assumptions baseline this record depends on. |

## 8. Consumption by downstream work

| Downstream activity | What it must take from this record |
| --- | --- |
| **Architecture Freeze gate** | Findings F-BW-1…F-PPA-6; open items OI-7…OI-10; change requests CR-F-001…003; adoption decisions on REQ-BUS-007/008 and REQ-OBS-001…003 |
| **Microarchitecture** | Drain-request threshold ≤ 8 words (4 selected); grant-latency chain ≤ 10 cycles; 32-word run limit; posted-access rule; HWM/latency instrumentation; recovery-class distinction |
| **Verification planning** | Criteria P1–P17 and negative criteria N1–N8; a run in which no N-criterion fires is inconclusive, not passing |
| **RTL planning** | `RING_BYTES` = 16384, `VFE_FIFO_DEPTH` = 32, threshold 4 words; peak-ingress formula `pclk ÷ hDec`; posted cross-domain accesses |
| **Physical-flow epic** | Timing targets and uncertainty budget; 37 observation points; risk register PR-1…PR-10; fallback levers L1–L7 with quantified consequences; **and the prerequisite register, which is entirely unsatisfied** |

## 9. Audit trail

| Field | Value |
| --- | --- |
| Performed by | Automated contributor (Claude), acting as coding/analysis agent |
| Story | `d02c9a26-2c88-4971-b331-e68b693f2beb` |
| Tasks | `81d99807-2ebd-44d7-9cc1-adc302e1e4b6`, `de7df692-e00e-43f2-a2ca-c85eb5f6678a`, `69ccc8ee-3fb2-4f68-8828-1ae539359f88` |
| Systems accessed | This Git repository only (read + branch write) |
| External systems accessed | **None.** No EDA tool, PDK, compute environment, or third-party service was accessed. |
| External communications sent | **None.** No person was contacted; no task was created or assigned. |
| Destructive operations | **None.** No file deleted, no history rewritten, no force push. |
| Production / security configuration changes | **None.** |
| Approvals obtained | **None.** All artifacts are `Proposed`. |
| Approvals claimed or implied | **None.** |
| Physical-flow executions | **None.** Prerequisites absent (§5). |
| Basis revision | `e991e57` on `claude/reference-soc-operating-assumptions` |
| Reproducibility | All `[CALC]` figures regenerate from `tools/feasibility/`; 20/20 criteria pass; the generator exits non-zero on regression |
