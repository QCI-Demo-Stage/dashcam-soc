<!-- GENERATED FILE — do not edit by hand.
     Regenerate with: node --experimental-strip-types tools/feasibility/report.ts
     Source of truth: tools/feasibility/inputs.ts + tools/feasibility/model.ts -->

# Feasibility calculation workbook — generated tables

Every figure below is `[CALC]`: reproducible arithmetic over the inputs recorded
in `tools/feasibility/inputs.ts`. **No figure here is a measurement.** Nothing was
obtained from synthesis, place-and-route, STA, power analysis, or silicon.

## 1. Frame geometry and payload

| Quantity | Formula | Value | Unit |
| --- | --- | --- | --- |
| Bytes per pixel | input | 2 | B/px |
| Active pixels per line | input `VID_WIDTH` | 640 | px |
| Active lines per frame | input `VID_HEIGHT` | 480 | lines |
| Active bytes per line | `VID_WIDTH x bpp` | 1,280 | B |
| Words per line | `activeBytesPerLine / 4` | 320 | words |
| Total clk_pix per line | `activeBytesPerLine + hBlank` | 1,568 | cyc |
| Total lines per frame | `VID_HEIGHT + vBlank` | 510 | lines |
| Total clk_pix per frame | `perLine x perFrame` | 799,680 | cyc |
| **Active frame bytes (payload)** | `W x H x bpp` | **614,400** | B (= 600 KiB) |
| Total frame bytes at pin rate | `clk_pix per frame x 1 B` | 799,680 | B (= 780.94 KiB) |
| Horizontal blanking overhead | `hBlank / totalPerLine` | 18.4 % | — |
| Vertical blanking overhead | `vBlank / totalLines` | 5.9 % | — |
| **Payload efficiency** | `activeFrameBytes / totalFrameBytes` | **76.9 %** | — |
| Qualification overhead | `1 - payloadEfficiency` | 23.2 % | — |

## 2. Ingress rate at nominal and worst-case pixel clock

| Quantity | Formula | Nominal (24 MHz) | Worst case (25 MHz) | Unit |
| --- | --- | --- | --- | --- |
| Line period | `totalPclkPerLine / pclk` | 65.33 | 62.72 | us |
| Frame period | `pclkPerFrame / pclk` | 33.32 | 31.98 | ms |
| Frame rate | `pclk / pclkPerFrame` | 30.01 | 31.26 | fps |
| **Peak pin ingress** | `pclk x 1 B` (active line) | **24.00** | **25.00** | MB/s |
| Frame-average payload rate | `activeFrameBytes / framePeriod` | 18.44 | 19.21 | MB/s |
| **Line-average payload rate** | `activeBytesPerLine / linePeriod` | **19.60** | **20.41** | MB/s |

The **line-average** figure is the binding sustained-service requirement: a full
line's payload must be moved within one line period, and vertical blanking cannot
be borrowed to help. The frame-average figure understates the requirement and must
not be used for DMA sizing.

## 3. Buffer capacity and elasticity

| Buffer | Capacity (B) | Capacity (KiB) | Fill time from empty with zero drain (us) | Depth (active lines) | Fraction of one frame |
| --- | --- | --- | --- | --- | --- |
| Async CDC FIFO, nominal usable depth | 128 | 0.13 | 5.12 | 0.100 | 0.1 % |
| Async CDC FIFO, worst-case usable depth | 124 | 0.12 | 4.96 | 0.097 | 0.1 % |
| SRAM ring buffer, at peak ingress | 16,384 | 16 | 655.36 | 12.800 | 2.7 % |
| SRAM ring buffer, at worst-case frame-average ingress | 16,384 | 16 | 852.99 | 12.800 | 2.7 % |

**No whole frame is ever resident.** The deepest buffer holds
12.8 active lines, i.e. 2.7 % of one frame.

The two ring rows bracket the real behaviour: a consumer that stalls during an
active line sees the peak figure, while a consumer that stalls for longer than a
line sees the frame-average figure, because blanking intervals contribute no
payload. The peak figure is the one used for every deadline in this record.

### 3.1 Why frame buffering was not an option

| Strategy | On-chip demand | Ratio to the 32 KiB SRAM budget |
| --- | --- | --- |
| Single full frame | 600 KiB | 18.75x |
| Double-buffered frames | 1200 KiB | 37.50x |
| Selected ring buffer | 16 KiB | 0.50x |

### 3.2 SRAM allocation against the fixed budget

| Allocation | Bytes | KiB |
| --- | --- | --- |
| Video ring | 16,384 | 16 |
| Descriptor / scratch | 8,192 | 8 |
| Reserve (unallocated) | 8,192 | 8 |
| **Total allocated** | **32,768** | **32** |
| Budget (fixed) | 32,768 | 32 |
| Slack | 0 | 0 |

## 4. Ring-size candidates and the largest safe configuration

| Ring size | Power of two | Within 16 KiB cap | Fits 32 KiB allocation | Elasticity at 25 MB/s peak (us) | Elasticity at Profile B rate (ms) | Depth (lines) | Implied macro area [EST] (mm2) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 KiB | PASS | PASS | PASS | 163.84 | 7.10 | 3.2 | 0.120 |
| 8 KiB | PASS | PASS | PASS | 327.68 | 14.21 | 6.4 | 0.240 |
| 16 KiB | PASS | PASS | PASS | 655.36 | 28.43 | 12.8 | 0.480 |

**Largest safe configuration: 16 KiB.** It is the largest
power-of-two size that is within the 16 KiB cap and still leaves the 8 KiB
descriptor/scratch allocation and the 8 KiB reserve intact inside the fixed 32 KiB
budget. Exceeding it would consume the reserve and requires change control.

## 5. Per-profile ingress and egress model

| Profile | Realm | Decimation H/V/F | pclk (MHz) | Kept geometry | Kept frame rate (fps) | Peak FIFO ingress (MB/s) | Sustained payload (MB/s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **A** — Full-rate bounded slice | silicon | 1/1/1 | 25 | 640 x 480 | 31.26 | 25.00 | 19.208 |
| **B** — Continuous decimated streaming | silicon | 4/4/2 | 24 | 160 x 120 | 15.01 | 6.00 | 0.577 |
| **B'** — Continuous decimated, stress | silicon | 4/4/1 | 24 | 160 x 120 | 30.01 | 6.00 | 1.153 |
| **C** — Continuous full-rate (simulation only) | simulation | 1/1/1 | 25 | 640 x 480 | 31.26 | 25.00 | 19.208 |

**Structural result:** peak FIFO ingress equals `vid_pclk / hDec`. Vertical and
frame decimation discard whole lines and whole frames and therefore reduce the
*sustained* rate only — they do **not** reduce the peak. Only a lower pixel clock
or horizontal decimation reduces the peak, and the peak is what sizes the FIFO and
sets the DMA service deadline.

### 5.1 SPI egress link utilization

SPI line rate = 12.5 Mb/s = 1.56 MB/s.

| Profile | Sustained payload (MB/s) | SPI link utilization | Within 80.0 % limit | Ring fill time if egress stalls (ms) |
| --- | --- | --- | --- | --- |
| B | 0.577 | 36.9 % | PASS | 28.43 |
| B' | 1.153 | 73.8 % | PASS | 14.21 |

Profile C requires a sink draining at least
19.60 MB/s, which exists only in simulation. No
silicon egress path reaches the full-rate payload figure, so continuous full-rate
capture in silicon is **not claimed** (REQ-BUF-006).

## 6. DMA service budget

### 6.1 Worst-case grant-latency chain

| Latency term | Cycles (clk_core) |
| --- | --- |
| FIFO write-pointer synchronization + occupancy compare | 3 |
| DMA request-to-address-issue | 2 |
| Arbiter grant decision | 1 |
| In-flight M0 single cycle must complete (REQ-BUS-007 bound) | 4 |
| **Subtotal — enumerated terms** | **10** |
| Unmodelled service-jitter allowance | 50 |
| **Total — budgeted grant latency** | **60** |

At 50 MHz the budgeted grant latency is
1.20 us.

### 6.2 Service cases

`No overrun` is a **functional** result: the FIFO never overflows. `Acceptable` is
the stricter **acceptance** result: the case additionally meets the egress-headroom,
bus-occupancy, and FIFO-occupancy limits. The distinction matters, because several
cases below work but are not acceptable.

| Case | Ingress (MB/s) | DMA egress capability (MB/s) | Egress headroom | Grant latency (us) | Peak FIFO occupancy (B) | Peak occupancy (% of usable) | No overrun | Acceptable |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Enumerated latency only (jitter allowance removed) | 25.00 | 100.00 | 4.00x | 0.20 | 21.0 | 17.0 % | PASS | PASS |
| Reference worst case (25 MHz pclk, no decimation, 50 MHz core, 1 WS) | 25.00 | 100.00 | 4.00x | 1.20 | 46.0 | 37.1 % | PASS | PASS |
| clk_core at the 25 MHz minimum functional bound | 25.00 | 50.00 | 2.00x | 2.40 | 76.0 | 61.3 % | PASS | FAIL |

The drain-request threshold is bounded above by the occupancy acceptance limit at
**8 words**; the baseline uses
4 words so the limit is met with margin rather
than exactly.

During an active line the video DMA occupies
25.0 % of the bus (peak contention), against
20.5 % averaged over the whole line period
including horizontal blanking (the figure used for bandwidth budgeting).

### 6.3 Starvation tolerance and blocking

| Quantity | Formula | Value | Unit |
| --- | --- | --- | --- |
| Usable FIFO capacity (worst case) | `31 words x 4 B` | 124 | B |
| Starvation tolerance from empty | `usableBytes / peakIngress` | 4.96 | us |
| Starvation tolerance from request threshold | `(usableBytes - thresholdBytes) / peakIngress` | 4.32 | us |
| Budgeted grant latency | `grantLatencyCycles / clk_core` | 1.20 | us |
| **Deadline margin** | `toleranceFromThreshold - grantLatency` | **3.12** | us |
| Net drain rate while granted | `egress - ingress` | 75.00 | MB/s |
| Max M0 blocking by one DMA run | `runLimitWords x cyclesPerWord / clk_core` | 1.28 | us |

### 6.4 Degradation cases — why REQ-BUS-007 and REQ-BUS-008 are needed

Each row removes one or both of the two requirements this analysis derives, and
shows the consequence. This is the evidence that the requirements are load-bearing
rather than stylistic.

| Case | Cyc/word | Egress (MB/s) | Headroom | Peak FIFO occupancy | Bus occupancy | Within grant-latency budget | No overrun | Acceptable |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| No REQ-BUS-008: per-word re-arbitration, REQ-BUS-007 ACK bound held | 7 | 28.57 | 1.14x | 37.1 % | 71.5 % | PASS | PASS | FAIL |
| No REQ-BUS-007: grant retained, but a slave may stall to the error timeout | 2 | 100.00 | 4.00x | 41.2 % | 20.5 % | FAIL | PASS | PASS |
| Neither requirement: per-word re-arbitration and timeout-length slave stalls | 67 | 2.98 | 0.12x | 41.2 % | 683.7 % | FAIL | FAIL | FAIL |

Reading of these results:

- **Without grant retention (REQ-BUS-008)** the design still moves enough bytes,
  but headroom collapses from 4.00x to
  1.14x and bus occupancy rises to
  71.5 %. It is not a throughput failure;
  it is an unacceptable-margin failure. Stating it as a throughput failure would be
  wrong.
- **Without the ACK bound (REQ-BUS-007)** a single slave stall of
  64 cycles pushes grant latency to
  70 cycles, which exceeds the
  60-cycle budgeted latency. The FIFO does not overflow
  on one such event, but the entire jitter allowance is consumed, so any second
  unmodelled delay does overflow.
- **Without both**, egress falls to
  2.98 MB/s against a
  25.00 MB/s requirement — a hard,
  unrecoverable throughput failure.

### 6.5 Minimum core clock: functional versus acceptable

| Quantity | Value |
| --- | --- |
| Lowest `clk_core` with no FIFO overrun (functional floor) | 14 MHz |
| Lowest `clk_core` meeting every acceptance limit | 41 MHz |
| Selected target | 50 MHz |
| Frequency margin of the target over the acceptable floor | 22.0 % |
| ADR-0002 "minimum functional" claim | 25 MHz |

The functional floor is set by the jitter allowance rather than by raw throughput:
at 14 MHz the DMA still has
1.12x
raw egress headroom, but the FIFO is almost exactly full at the end of a fully
budgeted grant latency.

**Finding.** The ADR-0002 claim that 25 MHz is the minimum functional core clock is
confirmed — the functional floor is 14 MHz — but
25 MHz does **not** meet the acceptance limits proposed here. The acceptance floor is
41 MHz. 25 MHz must therefore be documented as a
degraded fallback with stated consequences, not as an equally valid operating point.

### 6.6 SRAM wait-state sensitivity (open item OI-1)

| SRAM access cost | DMA egress capability (MB/s) | Egress headroom | Video-DMA bus occupancy | Within 25.0 % limit | No overrun |
| --- | --- | --- | --- | --- | --- |
| 2 cyc/word (1 SRAM wait state) | 100.00 | 4.00x | 20.5 % | PASS | PASS |
| 3 cyc/word (2 SRAM wait states) | 66.66 | 2.67x | 30.7 % | FAIL | PASS |
| 4 cyc/word (3 SRAM wait states) | 50.00 | 2.00x | 40.9 % | FAIL | PASS |
| 5 cyc/word (4 SRAM wait states) | 40.00 | 1.60x | 51.1 % | FAIL | PASS |

Aggregate bus utilization if the macro needs two wait states, at the target core
clock: **41.5 %** against the
40.0 % limit — FAIL.

## 7. Aggregate bus-utilization budget

### clk_core = 50 MHz (target)

| Contributor | Share of clk_core bandwidth | Basis |
| --- | --- | --- |
| Video DMA write to ring (M1) | 20.5 % | One line of payload per line period at 25 MHz pclk, 2 cyc/word |
| SPI egress DMA read from ring | 0.6 % | Profile B sustained rate, 2 cyc/word |
| CSU / host register and ring access (M0) | 10.0 % | Allocated budget (REQ-DMA-006), not a measurement |
| **Total** | **31.0 %** | Limit 40.0 % — PASS |
| Reserve | 69.0 % | Unallocated |

### clk_core = 25 MHz (minimum functional)

| Contributor | Share of clk_core bandwidth | Basis |
| --- | --- | --- |
| Video DMA write to ring (M1) | 40.9 % | One line of payload per line period at 25 MHz pclk, 2 cyc/word |
| SPI egress DMA read from ring | 1.2 % | Profile B sustained rate, 2 cyc/word |
| CSU / host register and ring access (M0) | 10.0 % | Allocated budget (REQ-DMA-006), not a measurement |
| **Total** | **52.0 %** | Limit 40.0 % — FAIL |
| Reserve | 48.0 % | Unallocated |

## 8. Preliminary timing and clock-uncertainty budget

| Uncertainty term | Value (ns) | Evidence |
| --- | --- | --- |
| External oscillator period jitter | 0.10 | [EST] — no oscillator selected (OI-5) |
| Post-CTS clock-tree skew allowance | 0.25 | [EST] |
| On-chip variation / derate allowance | 0.15 | [EST] |
| **Sum of terms** | **0.50** | [CALC] |
| `set_clock_uncertainty` to program | 0.50 | Decision — covers the sum: PASS |

| Clock | Target | Period (ns) | Uncertainty (ns) | Required slack (ns) | Budget left for logic (ns) | Overhead |
| --- | --- | --- | --- | --- | --- | --- |
| `clk_core` | 50 MHz | 20.00 | 0.50 | 1.00 | 18.50 | 7.5 % |
| `clk_pix` | 25 MHz | 40.00 | 0.50 | 1.00 | 38.50 | 3.8 % |
| `clk_aon` | 32.768 kHz | 30517.58 | 0.50 | 0.00 | 30517.08 | 0.1 % |

### 8.1 Source-synchronous video port input timing

| Quantity | Value | Unit |
| --- | --- | --- |
| `vid_pclk` period at the timed maximum | 40.00 | ns |
| Assumed sensor data-valid window [EST] | 10.00 | ns |
| Valid window as a fraction of the period | 25.0 | % |
| On-chip setup+hold budget after uncertainty | 9.50 | ns |
| Feasible | PASS | — |

## 9. Preliminary area arithmetic — all [EST], unverified

| Quantity | Formula | Value (mm2) | Evidence |
| --- | --- | --- | --- |
| Logic area at the bottom-up subtotal | 44 kGE x 5 um2/GE | 0.220 | [EST] |
| Logic area at the threshold | 70 kGE x 5 um2/GE | 0.350 | [EST] |
| SRAM macro area | 32 KiB x 0.03 mm2/KiB | 0.960 | [EST] PLACEHOLDER — OI-1 |
| **Total core area** | logic threshold + SRAM | **1.310** | [CALC] over [EST] inputs |
| Threshold | REQ-PPA-002 | 1.500 | Decision |
| Margin to threshold | threshold - total | 0.190 | [CALC] |
| Implied die area at 50.0 % utilization | total / utilization | 2.620 | [CALC] |

SRAM macros account for 73.3 % of the estimated core
area, so the single largest area uncertainty in the project is the unverified
per-KiB macro figure. Confirming it is **open item OI-1** and it gates any
meaningful area conclusion.

## 10. Machine-evaluated feasibility criteria

Criteria **C-DMA-10, C-DMA-11 and C-DMA-12 are negative criteria**: each asserts
that a configuration *without* one of the newly derived requirements breaks. They
pass when the unprotected configuration is shown to be unacceptable, which is the
evidence that the requirement is load-bearing.

| ID | Criterion | Observed | Limit | Result |
| --- | --- | --- | --- | --- |
| C-BW-1 | No whole frame is resident on chip: deepest buffer < one active frame | 2.7 % of a frame | < 100 % | PASS |
| C-BW-2 | SRAM allocation fits the fixed 32 KiB budget | 32 KiB allocated | <= 32 KiB | PASS |
| C-BW-3 | Selected ring size is the largest safe power-of-two configuration | 16 KiB | 16 KiB | PASS |
| C-DMA-1 | DMA egress capability exceeds worst-case peak ingress | 100.00 MB/s vs 25.00 MB/s | headroom > 1x | PASS |
| C-DMA-2 | Worst-case FIFO occupancy stays below the usable depth (no overrun) with the jitter allowance applied | 46.0 B of 124 B | < 124 B | PASS |
| C-DMA-3 | Worst-case FIFO occupancy stays within the 50.0 % acceptance limit | 37.1 % | <= 50.0 % | PASS |
| C-DMA-4 | Video-DMA bus occupancy stays within the REQ-BUF-005 limit at the nominal SRAM assumption | 20.5 % | <= 25.0 % | PASS |
| C-DMA-5 | Aggregate bus utilization at the target core clock stays within the budget | 31.0 % | <= 40.0 % | PASS |
| C-DMA-6 | Egress headroom meets the minimum acceptable ratio at the reference worst case | 4.00x | >= 2.00x | PASS |
| C-DMA-7 | Drain-request threshold is at or below the bound imposed by the occupancy acceptance limit | 4 words | <= 8 words | PASS |
| C-DMA-8 | Selected clk_core target is at or above the acceptance floor derived from the service model | 50 MHz | >= 41 MHz | PASS |
| C-DMA-9 | The ADR-0002 25 MHz "minimum functional" claim is functionally correct (no overrun) | 61.3 % FIFO occupancy, no overrun | no overrun | PASS |
| C-DMA-10 | NEGATIVE: removing grant retention (REQ-BUS-008) must break an acceptance limit | headroom 1.14x, occupancy 71.5 % | must be unacceptable | PASS |
| C-DMA-11 | NEGATIVE: removing the slave ACK bound (REQ-BUS-007) must exhaust the jitter allowance | 70 cyc grant latency | must exceed the 60 cyc budget | PASS |
| C-DMA-12 | NEGATIVE: removing both requirements must be a hard throughput failure | egress 2.98 MB/s vs ingress 25.00 MB/s | egress must fall below ingress | PASS |
| C-EGR-1 | Profile B SPI link utilization within limit | 36.9 % | <= 80.0 % | PASS |
| C-PPA-1 | Programmed clock uncertainty covers the sum of enumerated uncertainty terms | 0.50 ns vs 0.50 ns | programmed >= sum | PASS |
| C-PPA-2 | clk_core period leaves a workable logic budget after uncertainty and required slack | 18.50 ns of 20.00 ns | > 0 ns | PASS |
| C-PPA-3 | Video port input timing is feasible against the assumed sensor valid window | 9.50 ns budget | > 0 ns | PASS |
| C-PPA-4 | Estimated core area within the REQ-PPA-002 threshold (over UNVERIFIED macro area — OI-1) | 1.310 mm2 | <= 1.500 mm2 | PASS |

**20 of 20 criteria pass.**

