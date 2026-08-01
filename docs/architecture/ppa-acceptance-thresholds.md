# Preliminary PPA Acceptance Thresholds

| Field | Value |
| --- | --- |
| Document ID | ARCH-PPA-001 |
| Version | 0.1 |
| Status | **Proposed / preliminary** — awaiting Architecture Freeze gate approval. The feasibility-analysis story has now reported against these thresholds; see [§5](#5-feasibility-record-confirmation-status) |
| Derived from | [ADR-0001](adr/ADR-0001-video-input-interface-and-buffer-strategy.md), [ADR-0002](adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md) |
| Requirements | REQ-PPA-001 … REQ-PPA-008 |

## 1. How to read this document

Thresholds exist so that downstream feasibility, synthesis, and physical work have
numeric targets to test against. They are **not** measurements. Each figure is
labelled with its evidence class:

| Class | Meaning |
| --- | --- |
| **Fixed** | A decision, not an estimate (e.g. "SRAM ≤ 32 KiB"). Changing it requires change control. |
| **`[CALC]`** | Arithmetic derived from stated assumptions; reproducible from the formulas shown. |
| **`[EST]`** | Engineering estimate with no measured backing yet. **Must** be confirmed or revised by the feasibility-analysis story before Architecture Freeze. |

A threshold is an **acceptance limit** (pass/fail at the relevant gate). Where a
more ambitious *goal* exists, it is stated separately and missing a goal is not a
failure.

No figure in this document was obtained from synthesis, place-and-route, static
timing analysis, power analysis, or silicon. Nothing here may be quoted as a
result.

## 2. Thresholds

### REQ-PPA-001 — Timing

| Item | Threshold | Class |
| --- | --- | --- |
| `clk_core` | Closes at **50 MHz** (20.0 ns) at the slow signoff corner with ≥ **1.0 ns (5 %)** positive setup slack, post-route | Target |
| `clk_pix` | Closes at **25 MHz** (40.0 ns), i.e. timed above the 24 MHz nominal | Target |
| `clk_aon` | Closes at 32.768 kHz (trivial; checked, not optimised) | Target |
| Setup violations | **Zero** unwaived at all signoff corners | Fixed |
| Hold violations | **Zero** unwaived at all signoff corners | Fixed |
| Exceptions | The only permitted timing exceptions are the enumerated CDC crossings (CDC-1 … CDC-4, RDC-1 in ADR-0002 §6.2), declared as false paths with a documented justification each | Fixed |
| Goal (not a threshold) | 60 MHz `clk_core` if it emerges without extra effort | — |

Measurement: post-route STA across the defined corners in the selected open flow.
Confirmation of 50 MHz closure with the selected SRAM macros is **open item OI-2**.

### REQ-PPA-002 — Area

Bottom-up standard-cell estimate (1 GE = one 2-input NAND equivalent):

| Block | Estimate | Basis |
| --- | --- | --- |
| VFE (qualification FSM, byte assembler, decimation, counters, 32 × 32 b async CDC FIFO) | 9 kGE `[EST]` | FIFO dominates (~1,024 flops ≈ 6 kGE); may be re-implemented as a small dual-port macro if area analysis demands (microarchitecture decision) |
| Video DMA + ring pointer management | 4 kGE `[EST]` | Pointer arithmetic, watermark/limit comparators, Wishbone master FSM |
| Wishbone arbiter + decoder + mux | 2 kGE `[EST]` | 2 masters, 12 slaves, 32-bit mux |
| CSU (boot FSM + I2C descriptor sequencer) | 5 kGE `[EST]` | FSM plus a small descriptor pointer engine |
| INTC (16 sources) | 1.5 kGE `[EST]` | Status/enable/test registers plus aggregation |
| Reset/clock manager | 1 kGE `[EST]` | Reset synchronizers, cause register, block enables |
| Timer (32-bit + prescaler) | 1.5 kGE `[EST]` | — |
| Watchdog (AON, 32-bit + prescaler + lock) | 2 kGE `[EST]` | — |
| UART (8-deep FIFOs) + bus bridge | 6 kGE `[EST]` | FIFOs and the bridge command parser dominate |
| I2C master | 3 kGE `[EST]` | — |
| SPI master | 3 kGE `[EST]` | — |
| GPIO ×8 | 1 kGE `[EST]` | — |
| Register glue, ID/version, spare | 5 kGE `[EST]` | — |
| **Subtotal** | **≈ 44 kGE** `[EST]` | — |
| **Threshold with uncertainty margin (≈ 1.6×)** | **≤ 70 kGE** | `[EST]` |

| Item | Threshold | Class |
| --- | --- | --- |
| Standard-cell logic | ≤ 70 kGE, equivalently ≤ **0.35 mm²** assuming ≈ 5 µm² per GE for a mature open node | `[EST]` |
| On-chip SRAM macro area | ≤ **0.96 mm²**, assuming ≤ 0.03 mm² per KiB at 32 KiB — **this per-KiB figure is a placeholder and must be replaced with the selected macro's datasheet area (OI-1)** | `[EST]`, unverified |
| Total core area (logic + macros + margin) | ≤ **1.5 mm²** | `[EST]` |
| Placement utilization at first floorplan | ≤ 50 % (see REQ-PPA-007) | `[EST]` |

If OI-1 shows the SRAM macro area exceeds the placeholder, the first lever is
reducing `RING_BYTES` from 16 KiB toward 4 KiB (still ≥ 170 µs of elasticity at
peak rate `[CALC]`), **not** relaxing the area threshold.

### REQ-PPA-003 — Memory capacity

| Item | Threshold | Class |
| --- | --- | --- |
| Total on-chip SRAM | ≤ **32 KiB** | Fixed |
| Video ring buffer | ≤ **16 KiB** | Fixed |
| Descriptor/scratch | ≤ 8 KiB | Fixed |
| Reserve (unallocated) | ≥ 8 KiB at Architecture Freeze | Fixed |
| External memory | **None** | Fixed (REQ-SCP-002) |

### REQ-PPA-004 — Power

| Item | Threshold | Class |
| --- | --- | --- |
| Total estimated power, nominal corner, `clk_core` = 50 MHz, Profile B active | ≤ **60 mW** | `[EST]` |
| Leakage share | Informational only; reported, not bounded | — |
| Measurement method | Post-route power analysis with realistic switching activity from a Profile B simulation (VCD/SAIF-driven), in the selected open flow | — |

Transparency note: 60 mW is an **engineering budget** chosen to bound the design,
not a bottom-up derivation — a credible derivation needs the standard-cell library
and macro power data. It exists so that a 300 mW result is recognised as a problem
and investigated. It must be revised once library data is available (OI-1).

### REQ-PPA-005 — Throughput / functional performance

| Item | Threshold | Class |
| --- | --- | --- |
| Ingress capability | Sustains 640 × 480 RGB565 at 30 fps (**18.43 MB/s** average, **24 MB/s** peak) into the ring | `[CALC]` |
| Video DMA service | CDC FIFO drain deadline of **5.33 µs** met under worst-case arbitration; measured worst-case FIFO occupancy reported | `[CALC]` |
| Bus occupancy for video DMA | ≤ 25 % of `clk_core` bandwidth (estimate ≈ 20 %) | `[CALC]` |
| Profile C (simulation, full frames) | **Zero** dropped frames and **zero** data mismatches over a ≥ 100-frame regression with a sink draining ≥ 19.6 MB/s | Fixed |
| Profile B (silicon, 160 × 120 @ 15 fps to SPI) | **Zero** dropped frames over a ≥ 1,000-frame run; SPI link utilization ≈ 37 % | `[CALC]` |
| Profile A (silicon, bounded slice) | Captures `SLICE_LIMIT` bytes at full rate and terminates with `SLICE_DONE`, never `RING_OVF` | Fixed |
| Overflow behaviour under deliberate starvation | Drops are frame-granular, status is sticky, counters increment, and capture self-recovers at the next frame boundary — verified by directed tests | Fixed |
| Not claimed | Continuous full-rate capture in silicon (no egress path exists — D-009) | Fixed |

### REQ-PPA-006 — Physical verification

| Item | Threshold | Class |
| --- | --- | --- |
| DRC | Clean; documented waivers only | Fixed |
| LVS | Clean; **no** unresolved mismatches, no waivers | Fixed |
| Antenna | Clean; documented waivers only | Fixed |
| Density / metal fill | Within PDK rules | Fixed |
| IR-drop / EM | Checked where the selected open flow supports it; results reported even if unbounded | Fixed |
| Not claimed | Automotive qualification, ISO 26262 compliance, foundry production readiness, silicon-proven operation | Fixed |

### REQ-PPA-007 — Implementation robustness

| Item | Threshold | Class |
| --- | --- | --- |
| Placement utilization, first floorplan iteration | ≤ 50 % — deliberately conservative to protect routability with SRAM macros in an open flow | `[EST]` |
| Routing | Zero unresolved shorts/opens; congestion reported | Fixed |
| Lint | Zero errors; warnings triaged with documented waivers | Fixed |
| CDC/RDC analysis | Zero unwaived violations; every waiver maps to an entry in the CDC table (ADR-0002 §6.2) | Fixed |
| Reproducibility | Full run reproducible from archived scripts, tool versions, and configuration | Fixed |

### REQ-PPA-008 — Clock uncertainty and timing-exception policy

Added by the feasibility record (D-031).

| Item | Threshold | Class |
| --- | --- | --- |
| Programmed `clk_core` clock uncertainty | ≥ the sum of the enumerated terms: external oscillator jitter (0.10 ns `[EST]`) + post-CTS skew allowance (0.25 ns `[EST]`) + OCV/derate allowance (0.15 ns `[EST]`) = **0.50 ns** | `[EST]` |
| Period budget left for logic at 50 MHz after uncertainty and the REQ-PPA-001 slack requirement | **18.50 ns of 20.00 ns** (7.5 % overhead) | `[CALC]` |
| Permitted timing exceptions | **Only** CDC-1 … CDC-4 and RDC-1 (ADR-0002 §6.2). Any additional exception requires written justification and architecture-owner approval | Fixed |
| Video port input timing | On-chip setup+hold budget of 9.50 ns at 25 MHz, against an assumed 10 ns sensor data-valid window | `[EST]`, unverified — **OI-9** |

Transparency note: the programmed 0.50 ns currently **exactly equals** the sum of
the enumerated terms, leaving no allowance for uncertainty sources not enumerated.
Raising it to 0.75 ns would cost 1.25 % of the period and is **recommended** by
[FEAS-PPA-001 §2.3](../feasibility/ppa-validation-assumptions-and-handoff.md#23-period-budget-after-uncertainty),
but is left as an architecture-owner decision.

## 3. Failure handling

If any threshold cannot be met, the sequence is:

1. Record the measured value and the gap; do not silently relax the threshold.
2. Apply the pre-agreed levers in order: reduce `RING_BYTES`; reduce `clk_core`
   toward the 25 MHz minimum (with the bandwidth consequence re-derived); reduce
   `VID_WIDTH`/`VID_HEIGHT`; reduce peripheral count.
3. If no lever closes the gap, raise a change request with impact analysis and
   **escalate to the architecture owner** — threshold relaxation is a human
   decision, never an automated one.

## 4. Traceability

Each threshold traces upward to the operating-assumptions baseline and downward
to the feasibility-analysis and physical-closure evidence that will confirm it;
see [requirement-register-and-traceability.md](../requirements/requirement-register-and-traceability.md).

## 5. Feasibility-record confirmation status

§1 of this document requires that every `[EST]` figure "**must** be confirmed or
revised by the feasibility-analysis story before Architecture Freeze". That story
has now run and is recorded as
[FEAS-REC-001](../feasibility/feasibility-record.md). This section reports what it
could and could not confirm.

> **It confirmed no `[EST]` area or power figure**, because doing so requires a
> selected PDK, cell library, and SRAM macro, and requires running the physical
> flow. **No physical-implementation flow has been executed, configured,
> scheduled, or triggered**, and its prerequisites — repository reference, branch,
> PDK configuration, tool access — are all unsatisfied. Five of the seven original
> thresholds therefore remain unconfirmed.

| Threshold | Class | Verdict | Detail |
| --- | --- | --- | --- |
| REQ-PPA-001 timing | Target | **Not confirmable** — needs STA (OI-2) | The *period budget* is confirmed workable (18.50 ns for logic) and the 50 MHz target is confirmed **justified by the service model**: the derived acceptance floor is 41 MHz, giving 22 % frequency margin |
| REQ-PPA-002 area | `[EST]` | **Not confirmable** | Arithmetic is self-consistent (1.310 mm² against a 1.500 mm² threshold), but SRAM macros are **73.3 %** of that total and rest on a placeholder. **OI-1 gates any area conclusion.** No "the design fits" claim is supportable |
| REQ-PPA-003 memory | Fixed | **Confirmed** | Allocation closes exactly: 16 KiB ring + 8 KiB scratch + 8 KiB reserve = 32 KiB. 16 KiB is confirmed as the **largest safe** ring. Slack is **zero** — new open item OI-7 |
| REQ-PPA-004 power | `[EST]` | **Not confirmable** | No library or macro power data exists. Method requirements strengthened: a power figure must cite the Profile B activity file it used, which in turn requires working RTL simulation |
| REQ-PPA-005 throughput | `[CALC]` | **Confirmed and refined** | Two figures revised for worst case: sustained DMA requirement **19.6 → 20.41 MB/s** (CR-F-001) and CDC-FIFO drain deadline **5.33 → 4.96 µs** (CR-F-002). Design still passes with 4.00× egress headroom, 37.1 % worst-case FIFO occupancy, and 20.5 % bus occupancy |
| REQ-PPA-006 physical verification | Fixed | **Not confirmable** | Requires flow execution. Observation points defined in FEAS-PPA-001 §5.6 |
| REQ-PPA-007 robustness | `[EST]` | **Not confirmable** | Requires a floorplan. Implied die area computed at 2.620 mm². Two **process** risks added (PR-6, PR-10): a power number without a stated activity source, and timing exceptions added during closure — both produce passing reports that are not true |
| REQ-PPA-008 clock uncertainty | `[EST]` | **New**, added by this record | See §REQ-PPA-008 above |

### 5.1 Change requests raised against this document's inputs

| CR | Against | Change | Status |
| --- | --- | --- | --- |
| CR-F-001 | Ingress rate in ARCH-OAB-001 §3.1 / ADR-0001 §6 | Peak **25.00 MB/s** at the timed-maximum pclk; sustained service requirement **20.41 MB/s**; retain 18.43 MB/s labelled as the *nominal frame average* | **Proposed — not approved** |
| CR-F-002 | 5.33 µs drain deadline in ADR-0001 §6 / REQ-BUF-005 | **4.96 µs** absolute, **4.32 µs** from the drain-request threshold | **Proposed — not approved** |
| CR-F-003 | "25 MHz minimum functional" in ADR-0002 §6.1/§6.4 | Split into a **14 MHz functional floor** and a **41 MHz acceptance floor**; label 25 MHz a degraded fallback with its two breached limits stated | **Proposed — not approved** |

### 5.2 Additional levers now quantified

§3 lists the failure-handling levers qualitatively. FEAS-PPA-001 §6.2 quantifies
the consequence of each, and adds one caution worth repeating here: against the
highest-impact risk — SRAM macro area exceeding the placeholder — **only the
ring-reduction and total-SRAM-reduction levers act on macro area at all**.
Reducing `clk_core`, reducing the peripheral count, or deepening the FIFO does not
help, and deepening the FIFO makes the area problem worse.
