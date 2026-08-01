# DMA Service Budget and Arbitration Margin

| Field | Value |
| --- | --- |
| Document ID | FEAS-DMA-001 |
| Version | 0.1 |
| Status | **Proposed** — analysis only; no approval obtained or implied |
| Story | Demonstrate Video, Memory, DMA, and Preliminary PPA Feasibility (`d02c9a26-2c88-4971-b331-e68b693f2beb`) |
| Task | `de7df692-e00e-43f2-a2ca-c85eb5f6678a` — Model DMA service budget and arbitration margin |
| Upstream task dependency | `315010a5-090e-4e10-a5a3-650ba42f2432` — **not resolvable to an artifact in this repository**; see [FEAS-REC-001 §7](feasibility-record.md#7-unresolved-external-references) |
| Controlled input | [ARCH-OAB-001](../architecture/operating-assumptions-baseline.md), [ADR-0002](../architecture/adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md) |
| Companion | [Capture bandwidth and buffer budget (FEAS-BW-001)](capture-bandwidth-and-buffer-budget.md) |
| Executable workbook | [`tools/feasibility/`](../../tools/feasibility/) |
| Generated tables | [`generated/calc-tables.md`](generated/calc-tables.md), [`generated/dma-service.csv`](generated/dma-service.csv) |

## 1. Purpose and evidence class

This document models capture ingress against DMA egress over a common time
interval, establishes the minimum sustained and burst DMA service rate, the
bus-utilization budget, arbitration effects, and the maximum acceptable service
latency, and defines measurable no-overrun criteria plus error/status behaviour
when the assumptions are violated.

> **Every figure is `[CALC]`, never a measurement.** Nothing here came from
> synthesis, place-and-route, STA, power analysis, RTL simulation, or silicon. No
> RTL exists yet. See [FEAS-REC-001 §2](feasibility-record.md#2-evidence-and-approval-status).

Unit conventions and directional rounding rules are those of
[FEAS-BW-001 §2](capture-bandwidth-and-buffer-budget.md#2-inputs-units-formulas-and-rounding-rules)
and apply unchanged.

## 2. Memory-access and bus assumptions

| # | Assumption | Value | Class | Basis |
| --- | --- | --- | --- | --- |
| A1 | Bus protocol | Wishbone B4 Classic Standard, 32-bit, single cycles, no bursts | DECISION | REQ-BUS-001 |
| A2 | SRAM access cost | **2 `clk_core` cycles per 32-bit word** (1 wait state) | `[EST]` | Assumed; the macro is unselected (**OI-1**). Swept over 1–4 wait states in §7. |
| A3 | Masters | M1 video DMA (high), M0 CSU/host bridge (low), fixed priority | DECISION | REQ-BUS-002 |
| A4 | Normal-operation slave ACK bound | **≤ 4 `clk_core` cycles** | `[EST]` | **New requirement REQ-BUS-007** — see §4.1 |
| A5 | Error timeout | 64 `clk_core` cycles → `ERR` | DECISION | REQ-BUS-003 |
| A6 | Grant retention | Grant held for the whole drain run while `CYC` is asserted | `[EST]` | **New requirement REQ-BUS-008** — see §4.2 |
| A7 | FIFO pointer synchronization | 3 `clk_core` cycles (2-flop synchronizer + occupancy compare) | `[EST]` | REQ-VID-009 |
| A8 | DMA request-to-address-issue | 2 `clk_core` cycles | `[EST]` | Microarchitecture allowance |
| A9 | Arbiter decision | 1 `clk_core` cycle | `[EST]` | Microarchitecture allowance |
| A10 | Drain-request threshold | 4 words FIFO occupancy | `[EST]` | Derived bound in §5.3 |
| A11 | Drain run limit | 32 words (full FIFO) | DECISION | Bounds M0 blocking, ADR-0002 §3.1 |
| A12 | Unmodelled service-jitter allowance | 50 `clk_core` cycles | `[EST]` | Deliberate margin for effects not enumerated |
| A13 | SRAM is a single logical target on the shared bus | one access per bus cycle | `[EST]` | Contention is therefore already captured by the arbiter model |

### 2.1 What A2 and A13 deliberately exclude

There is **no DRAM refresh, no bank conflict, no page miss, and no read-modify-write**
in this design, because there is no external memory (REQ-SCP-002) and the SRAM is
word-wide and byte-selectable (REQ-BUS-003). Excluding external memory removes the
single largest source of memory-access jitter in a typical video SoC. This is one
of the few places where the constrained scope makes the analysis *easier* rather
than harder, and it is worth stating explicitly so the absence of a refresh term
is not mistaken for an omission.

## 3. Ingress versus egress over a common interval

The common interval is **one line period at the worst-case pixel clock**:
62.72 µs, equal to 3,136 `clk_core` cycles at 50 MHz.

`[CALC]`

| Quantity | Formula | Value |
| --- | --- | --- |
| Line period (worst case) | `1568 ÷ 25 MHz` | 62.72 µs |
| `clk_core` cycles per line period | `62.72 µs × 50 MHz` | 3,136 cyc |
| Payload to move per line | `640 × 2` | 1,280 B = 320 words |
| DMA cycles consumed per line | `320 × 2` | 640 cyc |
| **Video-DMA bus occupancy (line average)** | `640 ÷ 3136` | **20.5 %** |
| **Video-DMA bus duty during an active line** | `ingress ÷ egress` | **25.0 %** |
| Peak ingress (burst requirement) | `pclk × 1 B` | 25.00 MB/s |
| Line-average ingress (sustained requirement) | `1280 B ÷ 62.72 µs` | 20.41 MB/s |
| DMA egress capability | `50 MHz ÷ 2 × 4 B` | 100.00 MB/s |
| **Egress headroom over peak** | `100.00 ÷ 25.00` | **4.00×** |
| Net drain rate while granted | `100.00 − 25.00` | 75.00 MB/s |

Two occupancy figures are reported deliberately and they are **not**
interchangeable:

- **20.5 % (line average)** is the correct figure for *bandwidth budgeting*, because
  it averages over the whole line period including horizontal blanking.
- **25.0 % (active-line duty)** is the correct figure for *contention analysis*,
  because during an active line the DMA really does need the bus a quarter of the
  time.

ADR-0001 §6 reports ≈ 20 % using the nominal pixel clock; that is **confirmed**,
and the worst-case value is 20.5 %.

### 3.1 Minimum sustained and burst DMA service rate

| Requirement | Value | Rounding | Basis |
| --- | --- | --- | --- |
| **Minimum sustained DMA service rate** | **20.41 MB/s** | R1 (up) | One line's payload per line period at 25 MHz pclk |
| **Minimum burst DMA service rate** | **25.00 MB/s** | R1 (up) | Instantaneous peak during an active line; the DMA must be able to drain at least this fast or the FIFO cannot recover |
| Actual DMA egress capability | 100.00 MB/s | R2 (down) | A2, A1 at 50 MHz |
| Required minimum egress headroom | **2.00×** | — | New acceptance limit (REQ-DMA-001); "greater than 1×" is a throughput statement, not an engineering margin |
| Achieved headroom | 4.00× | R2 (down) | — |

## 4. Arbitration effects

### 4.1 Slave ACK latency must be bounded in normal operation (REQ-BUS-007)

The existing bus specification bounds slave response only by the **64-cycle error
timeout** (REQ-BUS-003). A service budget cannot be built on an error threshold: if
any slave may legitimately stall for 64 cycles, then M1's worst-case grant latency
inherits that number.

`[CALC]` — consequence of using the error timeout as the service bound:

| Case | Grant latency | Against the budget | Peak FIFO occupancy | Overrun? |
| --- | --- | --- | --- | --- |
| With a 4-cycle ACK bound (A4) | 10 cyc enumerated, **60 cyc budgeted** | — | 46.0 B (37.1 %) | No |
| Slave permitted to stall to the error timeout | **70 cyc** | **exceeds the 60-cycle budget** | 51.0 B (41.2 %) | No, but the entire jitter allowance is consumed |

**Finding F-DMA-1.** A single slave stall of 64 cycles does **not** by itself
overflow the FIFO — the honest result is narrower than that. What it does is
consume the whole 50-cycle jitter allowance, so any *second* unmodelled delay in
the same window overflows. The design therefore needs a normal-operation ACK bound
as a requirement, not merely an error timeout.

**Proposed REQ-BUS-007.** *Every Wishbone slave shall acknowledge a Classic
Standard single cycle within 4 `clk_core` cycles in normal operation. No slave
shall insert wait states whose duration depends on another clock domain, on an
external interface, or on data availability. Cross-domain and external-interface
operations shall be posted: the bus cycle completes immediately and completion is
reported through a status bit and/or interrupt. The 64-cycle timeout of
REQ-BUS-003 remains an error backstop and shall not be treated as a service
bound.*

**Why this is load-bearing, with a concrete example.** ADR-0002 §3.2 places a
watchdog **register shadow** at `0x1000_5000` whose "config/pet path crosses to
AON". `clk_aon` is 32.768 kHz. A handshake across that boundary takes on the order
of two `clk_aon` periods ≈ **61 µs**. If such an access held the bus while waiting
for the far-side handshake, it would stall M1 for roughly **12× the entire FIFO
starvation tolerance** and overflow the video FIFO on every watchdog write. The
baseline's choice of the word "shadow" implies the correct non-blocking design;
REQ-BUS-007 makes that implication **binding and testable** instead of implied.
The same argument applies to UART, I2C, and SPI accesses, which must never stall
the bus waiting for a serial transaction.

### 4.2 Arbiter grant must be retained across a drain run (REQ-BUS-008)

ADR-0002 §3.1 derives the 1.28 µs M0 blocking figure from "the longest
uninterrupted DMA run … a full FIFO drain of 32 words", so uninterrupted
multi-word runs are already the baseline's intent. The intent is not stated as a
requirement anywhere, and the consequence of losing it is severe.

`[CALC]` — degradation cases:

| Case | Cyc/word | DMA egress | Headroom | Bus occupancy | Within grant-latency budget | No overrun | Acceptable |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Both requirements held (reference) | 2 | 100.00 MB/s | 4.00× | 20.5 % | PASS | PASS | **PASS** |
| No REQ-BUS-008: per-word re-arbitration, ACK bound held | 7 | 28.57 MB/s | 1.14× | 71.5 % | PASS | PASS | **FAIL** |
| No REQ-BUS-007: grant retained, slave may stall to timeout | 2 | 100.00 MB/s | 4.00× | 20.5 % | **FAIL** | PASS | PASS |
| **Neither requirement** | 67 | **2.98 MB/s** | **0.12×** | 683.7 % | FAIL | **FAIL** | **FAIL** |

**Finding F-DMA-2.** Losing grant retention alone is **not** a throughput failure —
28.57 MB/s still exceeds the 25.00 MB/s peak. It is a *margin* failure: headroom
collapses from 4.00× to 1.14× (below the 2.00× acceptance limit) and video-DMA bus
occupancy rises from 20.5 % to 71.5 % (far above the 25 % limit of REQ-BUF-005).
Describing it as a throughput failure would overstate the case; describing it as
acceptable would understate it.

**Finding F-DMA-3.** Losing **both** requirements is a hard, unrecoverable
throughput failure: egress falls to 2.98 MB/s against a 25.00 MB/s requirement, a
deficit of 8.4×. No buffer size recovers from a sustained deficit.

**Proposed REQ-BUS-008 (clarification, not a change).** *The arbiter shall retain
the grant of the currently granted master for as long as that master asserts
`CYC`. The video DMA shall assert `CYC` for the duration of a multi-word drain run
and shall limit a single run to 32 words so that maximum M0 blocking stays bounded
at 1.28 µs at 50 MHz.*

### 4.3 Fixed priority remains correct, and M0 starvation is bounded

| Direction | Worst case | Bound | Verdict |
| --- | --- | --- | --- |
| M1 blocked by M0 | one in-flight M0 single cycle | 4 cyc = 0.08 µs (A4) | Harmless against a 4.32 µs tolerance |
| M0 blocked by M1 | one full 32-word drain run | 64 cyc = **1.28 µs** | Confirms ADR-0002 §3.1 |
| M0 long-term starvation | — | ≥ 79.5 % of bus bandwidth available to M0 | M0 is a polling/configuration master with no deadline |

Because priority is fixed with M1 > M0 and the grant is retained (§4.2), M1 pays
the M0 in-flight cost **at most once per drain run**, not once per word. Round-robin
arbitration was rejected by D-014; this analysis confirms the rejection
quantitatively — round-robin would reintroduce exactly the per-word interference
modelled in §4.2.

## 5. Service margin and occupancy

### 5.1 Worst-case grant-latency chain

`[CALC]`

| Latency term | Cycles (`clk_core`) | Basis |
| --- | --- | --- |
| FIFO write-pointer synchronization + occupancy compare | 3 | A7 |
| DMA request-to-address-issue | 2 | A8 |
| Arbiter grant decision | 1 | A9 |
| In-flight M0 single cycle must complete | 4 | A4 / REQ-BUS-007 |
| **Subtotal — enumerated terms** | **10** | = 0.20 µs at 50 MHz |
| Unmodelled service-jitter allowance | 50 | A12 |
| **Total — budgeted grant latency** | **60** | **= 1.20 µs at 50 MHz** |

The 50-cycle jitter allowance is 5× the enumerated total. It exists so the budget
survives effects this analysis has not foreseen, and it is what makes the
"maximum acceptable service latency" figure defensible rather than optimistic.

### 5.2 Maximum acceptable service latency

`[CALC]`

| Quantity | Formula | Value |
| --- | --- | --- |
| Usable FIFO capacity (worst case) | `31 words × 4 B` | 124 B |
| Drain-request threshold | `4 words × 4 B` | 16 B |
| **Maximum acceptable service latency (from the threshold)** | `(124 − 16) B ÷ 25.00 MB/s` | **4.32 µs = 216 cyc** |
| Absolute starvation tolerance (from empty) | `124 B ÷ 25.00 MB/s` | 4.96 µs = 248 cyc |
| Budgeted worst-case latency | `60 cyc ÷ 50 MHz` | 1.20 µs |
| **Deadline margin** | `4.32 − 1.20` | **3.12 µs = 2.6× the budget** |

**The maximum acceptable DMA service latency for the selected mode is 4.32 µs
(216 `clk_core` cycles at 50 MHz).** Exceeding it overflows the CDC FIFO.

### 5.3 FIFO occupancy and the derived threshold bound

Peak occupancy is `thresholdBytes + peakIngress × grantLatency`. Requiring peak
occupancy to stay within the 50 % acceptance limit bounds the threshold:

```
4·W + peakIngress × grantLatency  ≤  0.50 × 124 B
4·W + 25.00 MB/s × 1.20 µs        ≤  62 B
4·W + 30 B                        ≤  62 B
W                                 ≤  8 words
```

`[CALC]` — the drain-request threshold is bounded above at **8 words**. The
baseline selects **4 words** so the limit is met with margin rather than exactly:

| Threshold | Peak occupancy | % of usable depth | Verdict |
| --- | --- | --- | --- |
| 4 words (selected) | 46.0 B | **37.1 %** | Inside the 50 % limit with margin |
| 8 words (derived bound) | 62.0 B | 50.0 % | Exactly at the limit — no margin |
| 16 words | 94.0 B | 75.9 % | Outside the limit |

### 5.4 Buffer occupancy behaviour over time

Steady-state behaviour is a sawtooth, not a monotonic fill:

```
occupancy
   ^
62 B ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─  50 % acceptance limit
46 B ─ ─ ─ ─ ─ ─ ─ ─ ─ ┬ ─ ─ ─ ─ ─ ─ ─ ─  worst-case peak
                       │╲
16 B ─ ─ ─ ─ ─ ─ ┬─────┤ ╲                drain-request threshold
                 │ ╱   │  ╲
   0 ────────────┴╱────┴───╲──────────────► time
                 ▲     ▲    ▲
          fill at 25   grant  drain at
          MB/s         latency 75 MB/s net
                       1.20 µs
```

| Phase | Duration at worst case | Rate |
| --- | --- | --- |
| Fill from empty to the 16 B threshold | 0.64 µs | +25.00 MB/s |
| Grant latency (occupancy keeps rising to 46.0 B) | 1.20 µs | +25.00 MB/s |
| Drain back to empty | 0.61 µs | −75.00 MB/s net |

The FIFO therefore returns to empty every ~2.5 µs during an active line and never
approaches its capacity. **Overflow is not a gradual accumulation — it can only
result from a single service event longer than 4.32 µs.** That is what makes the
no-overrun criterion in §8 a latency criterion rather than a bandwidth criterion.

### 5.5 Ring occupancy behaviour

The ring is three orders of magnitude more elastic than the FIFO:

| Profile | Ring ingress | Consumer capability | Net | Ring elasticity if the consumer stalls |
| --- | --- | --- | --- | --- |
| A (bounded slice) | 19.21 MB/s | none during capture (by design) | fills | Bounded by `SLICE_LIMIT` ≤ 16,384 B — terminates as `SLICE_DONE`, never `RING_OVF` |
| B | 0.576 MB/s | 1.56 MB/s (SPI) | **−0.99 MB/s** (drains) | 28.43 ms |
| B′ | 1.152 MB/s | 1.56 MB/s (SPI) | −0.41 MB/s (drains) | 14.21 ms |
| C (simulation) | 19.21 MB/s | ≥ 19.60 MB/s (TB sink) | drains | 852.99 µs |

In every declared profile the consumer keeps up, so ring occupancy is bounded
below its capacity by construction. `RING_OVF` is reachable only by a consumer
service failure lasting longer than the elasticity column, or by deliberate
injection in a directed test.

## 6. Bus-utilization budget

`[CALC]`

### At `clk_core` = 50 MHz (target)

| Contributor | Share | Basis |
| --- | --- | --- |
| Video DMA write to ring (M1) | 20.5 % | One line of payload per line period at 25 MHz pclk, 2 cyc/word |
| SPI egress DMA read from ring | 0.6 % | Profile B sustained rate, 2 cyc/word |
| CSU / host register and ring access (M0) | 10.0 % | **Allocated budget, not a measurement** (REQ-DMA-006) |
| **Total** | **31.0 %** | Limit 40.0 % — **PASS** |
| Reserve | 69.0 % | Unallocated |

### At `clk_core` = 25 MHz (ADR-0002 "minimum functional")

| Contributor | Share | Basis |
| --- | --- | --- |
| Video DMA write to ring (M1) | 40.9 % | As above at 25 MHz |
| SPI egress DMA read from ring | 1.2 % | As above at 25 MHz |
| CSU / host register and ring access (M0) | 10.0 % | Allocated budget |
| **Total** | **52.0 %** | Limit 40.0 % — **FAIL** |
| Reserve | 48.0 % | Unallocated |

The 10 % M0 allocation is a **budget that becomes a constraint on host-side
scripts**, not a prediction. A host polling loop that exceeds it invalidates this
analysis; §8 therefore includes a measurable criterion for it.

### 6.1 Minimum core clock: functional floor versus acceptance floor

`[CALC]` — by sweeping `clk_core` in 1 MHz steps:

| Quantity | Value |
| --- | --- |
| Lowest `clk_core` with no FIFO overrun (**functional floor**) | **14 MHz** |
| Lowest `clk_core` meeting every acceptance limit (**acceptance floor**) | **41 MHz** |
| Selected target | 50 MHz |
| Frequency margin of the target over the acceptance floor | 22.0 % |
| ADR-0002 "minimum functional" claim | 25 MHz |

**Finding F-DMA-4.** ADR-0002 §6.4 states 25 MHz as the minimum functional
`clk_core` and says the margin there "becomes uncomfortable". Both halves of that
statement are confirmed, and now quantified into two distinct numbers:

- The design still **functions** far below 25 MHz — the functional floor is
  **14 MHz**. That floor is where *both* margins are simultaneously exhausted: raw
  egress headroom has fallen to 1.12× and the FIFO is essentially full at the end
  of a fully budgeted grant latency. It is a cliff edge, not a usable operating
  point, and it is quoted only to bound the design space.
- The design is only **acceptable** at or above 41 MHz, because below that
  video-DMA bus occupancy breaks the 25 % limit of REQ-BUF-005.
- At 25 MHz specifically: no overrun, but FIFO occupancy reaches 61.3 % (limit
  50 %) and aggregate bus utilization reaches 52.0 % (limit 40 %).

25 MHz should therefore be documented as a **degraded fallback with stated
consequences**, not as an equally valid operating point. The 50 MHz target is
confirmed as appropriate, with 22 % frequency margin over the acceptance floor.

## 7. SRAM wait-state sensitivity (open item OI-1)

The selected SRAM macro is unknown. A2 assumes one wait state. `[CALC]` sweep:

| SRAM access cost | DMA egress | Headroom | Video-DMA bus occupancy | Within 25 % (REQ-BUF-005) | No overrun |
| --- | --- | --- | --- | --- | --- |
| **2 cyc/word (1 WS, assumed)** | 100.00 MB/s | 4.00× | **20.5 %** | **PASS** | PASS |
| 3 cyc/word (2 WS) | 66.66 MB/s | 2.67× | 30.7 % | **FAIL** | PASS |
| 4 cyc/word (3 WS) | 50.00 MB/s | 2.00× | 40.9 % | **FAIL** | PASS |
| 5 cyc/word (4 WS) | 40.00 MB/s | 1.60× | 51.1 % | **FAIL** | PASS |

**Finding F-DMA-5.** REQ-BUF-005's ≤ 25 % video-DMA bus occupancy limit is met
**only if the SRAM completes a 32-bit access in 2 `clk_core` cycles**. At two wait
states the design still functions with 2.67× headroom and no overrun, but occupancy
reaches 30.7 % and breaches REQ-BUF-005. The occupancy limit is therefore an
implicit constraint on SRAM macro selection that is not currently written down
anywhere.

Resolution options, for the architecture owner (**not** decided here):

1. **Preferred:** require a 1-wait-state SRAM configuration as a macro-selection
   criterion, making the constraint explicit at OI-1.
2. Raise the REQ-BUF-005 video-DMA occupancy limit from 25 % to 35 %. Note that
   this alone is **not sufficient**: at two wait states the *aggregate* bus
   utilization becomes **41.5 %** `[CALC]`, which breaches the 40 % budget of
   REQ-DMA-006 as well, so both limits would need raising. This is a change
   request against REQ-BUF-005 **and** REQ-DMA-006.
3. Accept 2 wait states and reduce `vid_pclk` or enable horizontal decimation to
   lower the payload rate.

This is escalated as **OI-8** rather than resolved, because it trades a
requirement threshold against a macro-selection constraint and that is a human
architecture decision.

## 8. Measurable no-overrun criteria (pass/fail)

These criteria are written to be evaluated by **simulation** now and by
**silicon/implementation measurement** later. Each names the instrument that
produces the observation. Criteria requiring an instrument that does not yet exist
in the register map are the reason for the REQ-OBS-* requirements in §9.

### 8.1 Throughput and occupancy criteria

| ID | Criterion | Threshold | Instrument | Evaluated by |
| --- | --- | --- | --- | --- |
| **P1** | Zero CDC-FIFO overflow events | `fifo_ovf_count` = 0 | VFE counter | Simulation, silicon |
| **P2** | Zero ring overflow events | `ring_ovf_count` = 0 | DMA counter | Simulation, silicon |
| **P3** | Zero DMA bus-error events | `dma_bus_err` never asserted | INTC / DMA status | Simulation, silicon |
| **P4** | Zero dropped frames | `frames_dropped` = 0 and `frames_captured` equals frames presented | VFE counters | Simulation, silicon |
| **P5** | Worst-case FIFO occupancy within the acceptance limit | `FIFO_HWM` ≤ 15 words (50 % of 31 usable) | **`FIFO_HWM` register (REQ-OBS-001)** | Simulation, silicon |
| **P6** | Worst-case FIFO occupancy consistent with this model | `FIFO_HWM` ≤ 12 words (predicted 46.0 B = 11.5 words) | `FIFO_HWM` | Simulation |
| **P7** | Worst-case ring occupancy within the acceptance limit | `RING_HWM` ≤ 50 % of `RING_BYTES` in Profiles B/B′/C | **`RING_HWM` register (REQ-OBS-001)** | Simulation, silicon |
| **P8** | Video-DMA bus occupancy within REQ-BUF-005 | ≤ 25 % of `clk_core` cycles | Bus-monitor count of M1 grant cycles (simulation); **`DMA_BUSY_CYC` counter (REQ-OBS-003)** in silicon | Simulation, silicon |
| **P9** | Aggregate bus occupancy within budget | ≤ 40 % of `clk_core` cycles | Bus monitor / `REQ-OBS-003` counters | Simulation, silicon |
| **P10** | M0 host traffic within its allocation | ≤ 10 % of `clk_core` cycles | Bus monitor; host-script accounting | Simulation |
| **P11** | Worst-case M1 grant latency within budget | ≤ 60 `clk_core` cycles | **`GRANT_LAT_MAX` register (REQ-OBS-002)** or bus-monitor assertion | Simulation, silicon |
| **P12** | Worst-case M0 blocking bounded | ≤ 64 `clk_core` cycles (1.28 µs at 50 MHz) | Bus monitor | Simulation |
| **P13** | Data integrity | Ring content, final `WPTR`, all status bits and all counters match the golden model exactly | TB checker (timing contract §7.2) | Simulation |

### 8.2 Profile-specific throughput criteria

| ID | Profile | Criterion | Threshold |
| --- | --- | --- | --- |
| **P14** | C (simulation, full rate) | P1–P6, P13 hold over a ≥ 100-frame regression with a sink draining ≥ 19.60 MB/s | Zero drops, zero mismatches |
| **P15** | B (silicon, decimated to SPI) | P1–P5, P7 hold over a ≥ 1,000-frame run | Zero drops; SPI link utilization ≈ 36.9 % |
| **P16** | B′ (stress) | P1–P5, P7 hold; SPI link utilization ≤ 80 % | 73.8 % measured expected |
| **P17** | A (silicon, bounded slice) | Captures `SLICE_LIMIT` bytes at full rate and terminates with `SLICE_DONE` | `RING_OVF` never set (assertion A13) |

### 8.3 Negative criteria — the overflow path must work

A design that never overflows in test has not demonstrated that its overflow
handling works. These criteria **require** a failure to be produced and handled:

| ID | Criterion | Method | Expected result |
| --- | --- | --- | --- |
| **N1** | Deliberate DMA starvation longer than 4.32 µs produces exactly one `FIFO_OVF` event and one dropped frame | TB stalls the bus / blocks M1 grant | `FIFO_OVF` set, `fifo_ovf_count` = 1, `frames_dropped` = 1, `frame_done` **not** asserted for that frame |
| **N2** | Capture self-recovers at the next frame boundary without host intervention | Continue the run after N1 | Next frame captured correctly; `STATUS.STATE` returns through `RESYNC` to `CAPTURE` |
| **N3** | Deliberate consumer stall longer than the ring elasticity produces `RING_OVF` with drop-newest semantics | TB stops advancing `RPTR` | `RING_OVF` set; `WPTR` never passes `RPTR` (assertion A10); no unread data overwritten |
| **N4** | Drop granularity is a whole frame | Inspect ring content after N1/N3 | Discontinuity aligned to a frame boundary; no torn frame presented as valid |
| **N5** | Sticky status survives a slow host | Delay status read after N1 | Status bit still set; event not lost |
| **N6** | Counter saturation is reported, not wrapped | Force a counter to its maximum | `CNT.CNT_SAT` set; counter holds at maximum |
| **N7** | A bounded slice is never misreported as an overflow | Run Profile A to `SLICE_LIMIT` | `SLICE_DONE` set, `RING_OVF` clear (assertion A13) |
| **N8** | An unmapped or illegal-width DMA access is reported, not silently dropped | Point `RING_BASE` outside the SRAM window | `dma_bus_err` raised, `sys_bus_timeout` raised, faulting address captured |

**A test run in which no N-criterion fires is an inconclusive run, not a passing
run.**

## 9. Error, status, and interrupt behaviour when assumptions are violated

### 9.1 Threshold conditions

| Condition | Trigger threshold `[CALC]` | Class | Status bit | Counter | Interrupt | Recovery |
| --- | --- | --- | --- | --- | --- | --- |
| FIFO near-full warning | occupancy ≥ 24 words (75 %) | Informational | `STATUS.FIFO_HIGH` (new) | — | none (observability only) | n/a |
| **FIFO overflow** | write attempted while full ⇒ service latency > **4.32 µs** | Error, frame-fatal | `ERR.FIFO_OVF` (RW1C) | `fifo_ovf_count` (saturating) | `vfe_fifo_ovf` | Drop to end of frame; auto-resync at next `vid_vsync` |
| Ring watermark | fill ≥ `DMA.WATERMARK` | Event | — | — | `dma_ring_half` | Consumer should drain |
| **Ring overflow** | write would pass `RPTR` ⇒ consumer stall > **28.43 ms** (Profile B) | Error, frame-fatal | `ERR.RING_OVF` (RW1C) | `ring_ovf_count` (saturating) | `dma_ring_ovf` | Drop-newest; drop to end of frame; auto-resync |
| **DMA bus error** | `ERR` response to a DMA access (unmapped / illegal width) | Error, frame-fatal | `DMA.STATUS.BUS_ERR` + faulting address | — | `dma_bus_err` | Abort frame; **capture disarmed** — requires host intervention (see §9.2) |
| **Bus timeout** | any cycle unacknowledged > 64 cyc | Error | bus status + faulting address | — | `sys_bus_timeout` | `ERR` returned to the master |
| Grant-latency budget exceeded | measured M1 grant latency > 60 cyc | Informational | `GRANT_LAT_MAX` (new) | — | none | n/a — a margin-erosion indicator, not a fault |
| Bounded slice complete | `SLICE_LIMIT` bytes written | **Normal completion** | `STATUS.SLICE_DONE` | — | `dma_slice_done` | Enter `IDLE` |

### 9.2 Recovery-class distinction

This record proposes one behavioural distinction that the baseline does not make
explicitly:

| Class | Conditions | Recovery |
| --- | --- | --- |
| **Self-recovering** | `FIFO_OVF`, `RING_OVF`, and all VFE frame-fatal errors | Automatic resync at the next frame boundary; no host action needed (REQ-VID-008) |
| **Host-intervention required** | `dma_bus_err`, `sys_bus_timeout` | Capture is disarmed and stays disarmed |

The rationale: a FIFO or ring overflow means the design was *too slow*, which the
next frame may well survive, so automatic retry is correct. A DMA bus error means
the DMA is *misconfigured* — pointing at an unmapped address, for example — and
automatic retry would generate an unbounded error storm at frame rate while never
succeeding. **Proposed REQ-DMA-009** makes this distinction binding.

### 9.3 Observability requirements this analysis makes necessary

Criteria P5–P11 cannot be evaluated with the register set defined so far: nothing
in the baseline records worst-case occupancy or latency. Peak occupancy is
precisely the quantity this whole analysis predicts, so it must be measurable, and
a counter of overflow *events* is not sufficient — it only reports that the margin
reached zero.

| Proposed requirement | Statement |
| --- | --- |
| **REQ-OBS-001** | The VFE shall provide a `FIFO_HWM` register recording the maximum CDC-FIFO occupancy observed since the last clear, and the DMA shall provide an equivalent `RING_HWM` register for ring fill level. Both shall be readable, saturating, and clearable only by explicit write or reset. |
| **REQ-OBS-002** | The DMA shall provide a `GRANT_LAT_MAX` register recording the maximum observed latency, in `clk_core` cycles, from drain-request assertion to first data phase; and a `STATUS.FIFO_HIGH` bit set when FIFO occupancy reaches 75 % of usable depth. |
| **REQ-OBS-003** | The DMA shall provide a `DMA_BUSY_CYC` saturating counter of `clk_core` cycles during which it held the bus grant, enabling bus-occupancy measurement (P8/P9) in silicon rather than only in simulation. |

These are cheap — three registers and two comparators — and they convert this
document's predictions from unfalsifiable estimates into measurable claims. Without
them, criteria P5, P6, P7, P8, P9 and P11 have no silicon evidence path and the
margin analysis can only ever be confirmed in simulation.

## 10. Proposed requirements introduced by this analysis

All are **Proposed**; none is approved. Full statements are registered in
[REQ-REG-001](../requirements/requirement-register-and-traceability.md).

| ID | Subject | Relationship to the existing baseline |
| --- | --- | --- |
| REQ-DMA-001 | Minimum sustained (20.41 MB/s) and burst (25.00 MB/s) DMA service rate; minimum 2.00× egress headroom | **Refines** REQ-BUF-005 with worst-case figures |
| REQ-DMA-002 | Drain-request threshold ≤ 8 words, selected 4 words; no-overrun invariant | New |
| REQ-DMA-003 | Enumerated worst-case grant-latency chain ≤ 10 cycles | New |
| REQ-DMA-004 | 50-cycle unmodelled jitter allowance; total budgeted latency ≤ 60 cycles | New |
| REQ-DMA-005 | Drain run limited to 32 words | **Formalizes** ADR-0002 §3.1 |
| REQ-DMA-006 | Aggregate bus-utilization budget ≤ 40 %; M0 allocation ≤ 10 % | New |
| REQ-DMA-007 | Worst-case FIFO occupancy ≤ 50 % of usable depth | New acceptance limit |
| REQ-DMA-008 | Egress link utilization ≤ 80 % | New acceptance limit |
| REQ-DMA-009 | Recovery-class distinction: self-recovering versus host-intervention-required | **Extends** REQ-BUF-003 |
| REQ-BUS-007 | Normal-operation slave ACK bound of 4 cycles; posted cross-domain and external-interface accesses | **New constraint on the bus contract** — needs architecture-owner confirmation |
| REQ-BUS-008 | Arbiter grant retention across a drain run | **Clarifies** an assumption already implicit in ADR-0002 §3.1 |
| REQ-OBS-001…003 | High-water-mark, grant-latency, and busy-cycle instrumentation | New, and required to make §8 measurable |

REQ-BUS-007 is the only item that adds a genuinely **new obligation on blocks
other than the DMA**, so it carries the highest review priority. It is escalated
in [FEAS-REC-001 §6](feasibility-record.md#6-findings-requiring-human-decision).

## 11. Conclusion

Within the stated assumptions, and conditional on REQ-BUS-007 and REQ-BUS-008
being adopted:

| Question | Answer |
| --- | --- |
| Is the selected mode serviceable without external memory? | **Yes** — 4.00× egress headroom, 37.1 % worst-case FIFO occupancy, 3.12 µs deadline margin |
| Minimum sustained DMA service rate | 20.41 MB/s |
| Minimum burst DMA service rate | 25.00 MB/s |
| Maximum acceptable service latency | 4.32 µs (216 `clk_core` cycles at 50 MHz) |
| Video-DMA bus occupancy | 20.5 % line average, 25.0 % active-line duty |
| Aggregate bus utilization | 31.0 % of 40.0 % budget |
| Is the 50 MHz `clk_core` target justified? | **Yes** — 22 % margin over the 41 MHz acceptance floor |
| Is 25 MHz a valid fallback? | **Functional but not acceptable** — must be documented as degraded (F-DMA-4) |
| Largest unresolved risk | SRAM wait states (F-DMA-5, OI-1/OI-8) |

**This conclusion is analysis, not evidence.** It is conditional on assumptions
A2, A4, A6–A13, on the adoption of REQ-BUS-007/008, and on the SRAM macro
resolving OI-1 favourably. It must be re-evaluated by simulation once RTL exists
and by implementation reports once the physical flow runs — and **no physical flow
has been run by this story.**
