# Capture Bandwidth and On-Chip Buffer Capacity

| Field | Value |
| --- | --- |
| Document ID | FEAS-BW-001 |
| Version | 0.1 |
| Status | **Proposed** — analysis only; no approval obtained or implied |
| Story | Demonstrate Video, Memory, DMA, and Preliminary PPA Feasibility (`d02c9a26-2c88-4971-b331-e68b693f2beb`) |
| Task | `81d99807-2ebd-44d7-9cc1-adc302e1e4b6` — Calculate capture bandwidth and on-chip buffer capacity |
| Controlled input | [Operating Assumptions Baseline (ARCH-OAB-001)](../architecture/operating-assumptions-baseline.md) |
| Companion | [DMA service and arbitration budget (FEAS-DMA-001)](dma-service-and-arbitration-budget.md) |
| Executable workbook | [`tools/feasibility/`](../../tools/feasibility/) — regenerate with `node --experimental-strip-types tools/feasibility/report.ts` |
| Generated tables | [`generated/calc-tables.md`](generated/calc-tables.md), [`generated/bandwidth-buffer.csv`](generated/bandwidth-buffer.csv) |

## 1. Purpose and evidence class

This document is the quantitative record proving that the selected reference mode
can capture video **without external memory**. It calculates the input data rate,
active and total frame memory, buffering depth, and buffering margin, and states
the overflow/drop behaviour that follows from those numbers.

> **Every figure in this document is `[CALC]` or `[EST]`, never a measurement.**
> Nothing here was obtained from synthesis, place-and-route, static timing
> analysis, power analysis, or silicon. No physical-implementation flow has been
> run by this story. See [FEAS-REC-001 §2](feasibility-record.md#2-evidence-and-approval-status).

| Class | Meaning |
| --- | --- |
| **DECISION** | Fixed by ARCH-OAB-001. Changing it requires change control. |
| **`[CALC]`** | Reproducible arithmetic over stated inputs. Regenerating the workbook must reproduce it exactly. |
| **`[EST]`** | Engineering estimate with no measured backing. Must be confirmed before Architecture Freeze. |

## 2. Inputs, units, formulas, and rounding rules

### 2.1 Unit conventions (normative for this document)

The baseline mixes binary and decimal conventions correctly but implicitly. They
are stated here so that no reader has to infer which one a figure uses:

| Symbol | Convention | Applies to |
| --- | --- | --- |
| `B` | exact integer bytes | payload and capacity counts |
| `KiB` | **binary**, 1 KiB = 1024 B | storage capacity only |
| `MB/s` | **decimal**, 1 MB/s = 10⁶ B/s | data rates only |
| `Hz`, `MHz` | decimal | clock frequencies |
| `cyc` | cycles of the named clock domain | latency and occupancy |
| `px`, `lines`, `words` | pixels, raster lines, 32-bit bus words | geometry and buffer depth |

A "word" is always 32 bits = 4 B, matching the Wishbone data width and the SRAM
word width (REQ-BUS-001).

### 2.2 Rounding rules (normative)

Rounding is **directional**, so that rounding can never manufacture margin:

| Rule | Direction | Applied to |
| --- | --- | --- |
| R1 | round **up** | any quantity the design must *supply* (required rates, required capacity, latencies to be tolerated) |
| R2 | round **down** | any quantity the design *offers* (available capability, deadlines, margins, reserves) |
| R3 | round **up** | utilization and occupancy percentages |
| R4 | round **down** | reserve and headroom percentages |
| R5 | **no rounding** | byte counts, cycle counts, word counts — these are exact integers |
| R6 | round **down** to the nearest power of two | buffer capacity selections |

Display precision: rates 2 decimal places (3 where the value is below 1 MB/s),
times 2 decimal places, percentages 1 decimal place. Rounding is applied for
display only; the workbook carries full precision internally.

### 2.3 Inputs

All inputs are recorded machine-readably in
[`tools/feasibility/inputs.ts`](../../tools/feasibility/inputs.ts). Reproduced here:

| Input | Value | Unit | Class | Source requirement |
| --- | --- | --- | --- | --- |
| Bytes per pixel | 2 | B/px | DECISION | REQ-VID-004 |
| Active pixels per line (`VID_WIDTH`) | 640 | px | DECISION | REQ-VID-005 |
| Active lines per frame (`VID_HEIGHT`) | 480 | lines | DECISION | REQ-VID-005 |
| Horizontal blanking | 288 | cyc(`clk_pix`) | DECISION | REQ-VID-006 |
| Vertical blanking | 30 | lines | DECISION | REQ-VID-006 |
| Pixels per 32-bit word | 2 | px/word | DECISION | REQ-VID-004, REQ-BUF-005 |
| `vid_pclk` nominal | 24 | MHz | DECISION | REQ-VID-006 |
| `vid_pclk` timed maximum | 25 | MHz | DECISION | REQ-VID-006 |
| `clk_core` target | 50 | MHz | DECISION | REQ-CLK-001 |
| CDC FIFO depth (`VFE_FIFO_DEPTH`) | 32 | words | DECISION | REQ-BUF-002 |
| CDC FIFO usable depth, nominal | 32 | words | `[EST]` | REQ-BUF-002 |
| CDC FIFO usable depth, worst case | 31 | words | `[EST]` | REQ-BUF-002 |
| Ring buffer (`RING_BYTES`) | 16,384 | B | DECISION | REQ-BUF-002 |
| Total on-chip SRAM | 32,768 | B | DECISION (fixed) | REQ-PPA-003 |
| Descriptor / scratch allocation | 8,192 | B | DECISION | REQ-PPA-003 |
| Reserve allocation | 8,192 | B | DECISION | REQ-PPA-003 |
| SPI egress line rate | 12.5 | Mb/s | DECISION | REQ-PER-003 |

**Worst-case selection rule.** Every worst-case figure in this document uses
`vid_pclk` = **25 MHz**, not the 24 MHz nominal, because REQ-VID-006 times the
interface for 25 MHz. Using the nominal for a worst case would understate the
requirement by 4.2 %.

**FIFO usable-depth assumption.** A gray-code asynchronous FIFO with an extra
pointer MSB makes all 32 entries usable. An implementation that distinguishes
full from empty by pointer equality alone loses one entry. Every worst-case
deadline here assumes the **lossy variant (31 words = 124 B)** so that a later
microarchitecture choice cannot invalidate this analysis. This is a deliberate
conservatism, not a claim about the implementation.

### 2.4 Formulas

| # | Quantity | Formula |
| --- | --- | --- |
| F1 | Active bytes per line | `VID_WIDTH × bytesPerPixel` |
| F2 | Words per line | `activeBytesPerLine ÷ 4` |
| F3 | Total `clk_pix` per line | `activeBytesPerLine + hBlank` (one byte per `clk_pix`) |
| F4 | Total lines per frame | `VID_HEIGHT + vBlank` |
| F5 | Total `clk_pix` per frame | `totalPclkPerLine × totalLinesPerFrame` |
| F6 | Active frame bytes (payload) | `VID_WIDTH × VID_HEIGHT × bytesPerPixel` |
| F7 | Total frame bytes at pin rate | `totalPclkPerFrame × 1 B` |
| F8 | Payload efficiency | `activeFrameBytes ÷ totalFrameBytesAtPinRate` |
| F9 | Line period | `totalPclkPerLine ÷ pclk` |
| F10 | Frame period | `totalPclkPerFrame ÷ pclk` |
| F11 | Frame rate | `pclk ÷ totalPclkPerFrame` |
| F12 | Peak pin ingress rate | `pclk × 1 B` (during an active line) |
| F13 | Frame-average payload rate | `activeFrameBytes ÷ framePeriod` |
| F14 | Line-average payload rate | `activeBytesPerLine ÷ linePeriod` |
| F15 | Peak FIFO ingress rate | `pclk ÷ hDec` |
| F16 | Sustained payload rate (profile) | `keptFrameBytes × keptFrameRate` |
| F17 | Buffer fill time from empty | `capacityBytes ÷ ingressRate` |
| F18 | Buffer depth in lines | `capacityBytes ÷ activeBytesPerLine` |
| F19 | Buffer depth as a fraction of a frame | `capacityBytes ÷ activeFrameBytes` |

## 3. Frame geometry, payload, and qualification overhead

`[CALC]` — all rows derived by F1–F8.

| Quantity | Formula | Value | Unit |
| --- | --- | --- | --- |
| Active bytes per line | F1 | 1,280 | B |
| Words per line | F2 | 320 | words |
| Total `clk_pix` per line | F3 | 1,568 | cyc |
| Total lines per frame | F4 | 510 | lines |
| Total `clk_pix` per frame | F5 | 799,680 | cyc |
| **Active frame memory (payload)** | F6 | **614,400** | B = 600 KiB |
| **Total frame memory at pin rate** | F7 | **799,680** | B = 780.94 KiB |
| Horizontal blanking overhead | `hBlank ÷ totalPclkPerLine` | 18.4 | % |
| Vertical blanking overhead | `vBlank ÷ totalLines` | 5.9 | % |
| **Payload efficiency** | F8 | **76.9** | % |
| **Qualification overhead** | `1 − payloadEfficiency` | **23.2** | % |

**Active versus total frame memory.** The distinction matters and is often
conflated:

- **Active frame memory (614,400 B)** is the payload a consumer would have to
  store to hold one complete frame. It is the figure that must be compared
  against the SRAM budget.
- **Total frame memory at pin rate (799,680 B)** is what would be stored if
  blanking intervals were captured as data. Blanking is **never** written
  (qualification rule Q2 — a byte is accepted only while `vid_href` is asserted),
  so this figure is an upper bound used only to derive the qualification
  overhead. It must not be used for storage sizing.

Traceability: REQ-VID-004, REQ-VID-005, REQ-VID-006.

## 4. Input data rate — nominal and worst case

`[CALC]` — derived by F9–F14.

| Quantity | Formula | Nominal (24 MHz) | **Worst case (25 MHz)** | Unit |
| --- | --- | --- | --- | --- |
| Line period | F9 | 65.33 | **62.72** | µs |
| Frame period | F10 | 33.32 | **31.98** | ms |
| Frame rate | F11 | 30.01 | **31.26** | fps |
| **Peak pin ingress** | F12 | 24.00 | **25.00** | MB/s |
| Frame-average payload rate | F13 | 18.44 | **19.21** | MB/s |
| **Line-average payload rate** | F14 | 19.60 | **20.41** | MB/s |

### 4.1 Which rate is the requirement

Three different "input data rates" exist and they are not interchangeable. Using
the wrong one is the most likely way to under-size the design:

| Rate | Worst-case value | What it sizes |
| --- | --- | --- |
| **Peak pin ingress** | 25.00 MB/s | The CDC FIFO depth and the DMA service deadline. This is the instantaneous rate during an active line; the FIFO must absorb it for the whole grant latency. |
| **Line-average payload** | 20.41 MB/s | The **sustained DMA service requirement**. A full line's payload must be moved within one line period; horizontal blanking is already counted, vertical blanking is not available to help. |
| **Frame-average payload** | 19.21 MB/s | Long-term ring occupancy and egress sizing only. |

**Finding F-BW-1.** The frame-average figure (19.21 MB/s worst case, 18.44 MB/s
nominal) **understates the sustained service requirement by 6.3 %** and must not
be used for DMA sizing. ARCH-OAB-001 §3.1 quotes 18.43 MB/s as the "ingress
rate", which is the nominal frame average. That figure is arithmetically correct
but is the wrong quantity for service analysis. This record uses 20.41 MB/s
(worst-case line average) as the sustained requirement and 25.00 MB/s as the
burst requirement. The ADR-0001 §6 figure of 19.6 MB/s is confirmed as the
*nominal* line average.

Traceability: REQ-VID-006, REQ-BUF-005, REQ-DMA-001.

### 4.2 Confirmation of the baseline's published figures

| Baseline figure | Source | This record | Verdict |
| --- | --- | --- | --- |
| 18.43 MB/s average ingress | ARCH-OAB-001 §3.1 | 18.44 MB/s (nominal frame average) | **Confirmed** (rounding differs in the last digit; 18.432 MB/s at exactly 30 fps) |
| 24 MB/s peak ingress | ARCH-OAB-001 §3.1 | 24.00 MB/s at nominal pclk | **Confirmed**, but incomplete: the peak at the *timed* pclk is 25.00 MB/s |
| 30.0 fps | ADR-0001 §6 | 30.01 fps | **Confirmed** |
| 33.3 ms frame period | ADR-0001 §6 | 33.32 ms | **Confirmed** |
| 65.3 µs line period | ADR-0001 §6 | 65.33 µs | **Confirmed** |
| 19.6 MB/s required sustained DMA rate | ADR-0001 §6 | 19.60 MB/s nominal, **20.41 MB/s worst case** | **Confirmed at nominal; revised upward for the worst case** |
| 600 KiB per frame | ADR-0001 §2.3 | 614,400 B = 600 KiB | **Confirmed** |
| 19× over the 32 KiB budget | ADR-0001 §2.3 | 18.75× | **Confirmed** (rounded up in the source) |
| 38× over budget for double buffering | ADR-0001 §2.3 | 37.50× | **Confirmed** (rounded up in the source) |
| 5.33 µs FIFO drain deadline | ADR-0001 §6 | 5.12 µs at 25 MHz with 32 usable words; **4.96 µs** at 25 MHz with 31 usable words | **Revised downward — see Finding F-BW-2** |
| 683 µs ring elasticity | ADR-0001 §6 | 655.36 µs at 25 MHz peak | **Revised downward** (the source used the nominal pclk) |
| 12.8 lines / 2.7 % of a frame at 16 KiB | ADR-0001 §6 | 12.8 lines / 2.7 % | **Confirmed** |

**Finding F-BW-2.** The published 5.33 µs FIFO drain deadline is derived from the
*nominal* 24 MHz pixel clock and the *optimistic* 32-word usable depth. At the
timed-maximum 25 MHz pclk and the conservative 31-word usable depth the deadline
is **4.96 µs — 7 % tighter**. All downstream service analysis in
[FEAS-DMA-001](dma-service-and-arbitration-budget.md) uses 4.96 µs. This does not
break the design (the margin remains large), but the published figure should be
corrected so that later work does not spend margin that does not exist.

## 5. Required storage and why frame buffering is impossible

`[CALC]`

| Strategy | On-chip demand | Ratio to the fixed 32 KiB SRAM budget | Verdict |
| --- | --- | --- | --- |
| Single full frame buffer | 600 KiB | **18.75×** | Not implementable |
| Double-buffered frames | 1,200 KiB | **37.50×** | Not implementable |
| Selected ring buffer | 16 KiB | 0.50× | Implementable |

The gap is not a margin question — it is nearly two orders of magnitude. This is
the arithmetic that makes the limited-streaming model in REQ-BUF-002 **mandatory
rather than a convenience**, and it is the direct consequence of excluding
external memory (REQ-SCP-002).

Traceability: REQ-BUF-001, REQ-BUF-002, REQ-SCP-002, REQ-PPA-003.

## 6. Buffering depth and margin

### 6.1 Buffer elasticity

`[CALC]` — derived by F17–F19.

| Buffer | Capacity (B) | Capacity (KiB) | Fill time from empty, zero drain | Depth (active lines) | Fraction of one frame |
| --- | --- | --- | --- | --- | --- |
| Async CDC FIFO, nominal usable depth | 128 | 0.13 | 5.12 µs | 0.100 | 0.1 % |
| **Async CDC FIFO, worst-case usable depth** | **124** | 0.12 | **4.96 µs** | 0.097 | 0.1 % |
| SRAM ring, at peak ingress (25.00 MB/s) | 16,384 | 16 | 655.36 µs | 12.800 | 2.7 % |
| SRAM ring, at worst-case frame-average (19.21 MB/s) | 16,384 | 16 | 852.99 µs | 12.800 | 2.7 % |

The two ring rows bracket the real behaviour: a consumer stalling *within* an
active line sees the peak figure; a consumer stalling for longer than a line sees
the frame-average figure, because blanking contributes no payload. **Every
deadline in this record uses the peak figure.**

**No whole frame is ever resident.** The deepest buffer holds 12.8 active lines,
2.7 % of one frame — satisfying REQ-BUF-002's "no complete frame shall ever be
resident on chip" by a factor of 37.5.

### 6.2 Line buffering

**There is no dedicated line buffer in the baseline, and none is required.** This
is a deliberate consequence of two decisions:

1. Decimation is **skip-only** (REQ-BUF-004): pixels and lines are discarded, never
   filtered or averaged. A filtering or binning decimator would need at least one
   full line of storage (1,280 B); a skipping decimator needs a counter.
2. No ISP function is implemented (REQ-SCP-003). Demosaic, lens-shading, and
   denoise are the functions that would force line buffering.

For comparison, the equivalent line-buffer depth of each stage is given in §6.1:
the FIFO holds 0.097 of a line and the ring holds 12.8 lines. Rejected candidate
B4 in ADR-0001 §2.3 (an explicit 8-line buffer, 8 × 1,280 B = 10,240 B = 10 KiB)
would consume 62.5 % of the ring's allocation to duplicate elasticity the ring
already provides.

Traceability: REQ-BUF-004, REQ-SCP-003.

### 6.3 Buffering margin

`[CALC]` — the margin figures depend on the DMA service model and are derived in
[FEAS-DMA-001 §5](dma-service-and-arbitration-budget.md#5-service-margin-and-occupancy).
Summary:

| Margin | Value | Basis |
| --- | --- | --- |
| FIFO starvation tolerance from empty | 4.96 µs | 124 B ÷ 25.00 MB/s |
| FIFO starvation tolerance from the drain-request threshold | 4.32 µs | (124 − 16) B ÷ 25.00 MB/s |
| Budgeted worst-case DMA grant latency | 1.20 µs | 60 `clk_core` cycles at 50 MHz |
| **FIFO deadline margin** | **3.12 µs (2.6× the budgeted latency)** | tolerance − latency |
| Worst-case peak FIFO occupancy | 46.0 B of 124 B = **37.1 %** | threshold + accumulation during grant latency |
| Ring elasticity if the consumer stalls, Profile B | **28.43 ms** | 16,384 B ÷ 0.576 MB/s |
| Ring elasticity if the consumer stalls, peak ingress | 655.36 µs | 16,384 B ÷ 25.00 MB/s |

The FIFO — not the ring — is the binding buffer. It has three orders of magnitude
less elasticity, so DMA service latency, not consumer service latency, is the
risk that must be controlled.

## 7. Largest safe buffering configuration

Constraints, in order of precedence:

| # | Constraint | Source |
| --- | --- | --- |
| K1 | Total on-chip SRAM ≤ 32,768 B (fixed) | REQ-PPA-003 |
| K2 | Ring ≤ 16,384 B | REQ-BUF-002, REQ-PPA-003 |
| K3 | Descriptor/scratch allocation of 8,192 B preserved | REQ-PPA-003 |
| K4 | Reserve of ≥ 8,192 B unallocated at Architecture Freeze | REQ-PPA-003 |
| K5 | `RING_BYTES` a power of two (pointer arithmetic without a modulo) | Video timing contract §6 |
| K6 | Ring must not hold a whole frame | REQ-BUF-002 |
| K7 | Drain-request threshold ≤ 8 words, derived from the FIFO occupancy acceptance limit | FEAS-DMA-001 §5.3 |

`[CALC]` — candidate evaluation:

| Ring size | K5 power of two | K2 within cap | K1/K3/K4 fits allocation | Elasticity at peak | Elasticity at Profile B rate | Depth (lines) | Implied macro area `[EST]` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 KiB | PASS | PASS | PASS | 163.84 µs | 7.10 ms | 3.2 | 0.120 mm² |
| 8 KiB | PASS | PASS | PASS | 327.68 µs | 14.21 ms | 6.4 | 0.240 mm² |
| **16 KiB** | **PASS** | **PASS** | **PASS** | **655.36 µs** | **28.43 ms** | **12.8** | **0.480 mm²** |

SRAM allocation at the selected configuration:

| Allocation | Bytes | KiB |
| --- | --- | --- |
| Video ring | 16,384 | 16 |
| Descriptor / scratch | 8,192 | 8 |
| Reserve (unallocated) | 8,192 | 8 |
| **Total allocated** | **32,768** | **32** |
| Budget (fixed) | 32,768 | 32 |
| **Slack** | **0** | **0** |

### 7.1 Selected configuration

**The largest safe buffering configuration is `RING_BYTES` = 16,384 B (16 KiB)
with `VFE_FIFO_DEPTH` = 32 words (128 B nominal, 124 B assumed usable) and a
drain-request threshold of 4 words.**

It is the largest power-of-two size that satisfies K1–K7 simultaneously. It is
"largest safe" rather than "largest possible" in a specific sense worth stating:

- The **total SRAM budget is exactly consumed** (zero slack). The ring cannot grow
  without taking bytes from the descriptor/scratch allocation or from the reserve.
- Taking bytes from the reserve would violate K4, which exists so that
  microarchitecture and verification work discovered after Architecture Freeze has
  somewhere to go. **Growing the ring past 16 KiB is therefore a change-control
  action, not a tuning decision** — even though it would fit in the 32 KiB total.
- Growing it is also of low value: at 16 KiB the ring already provides 28.43 ms of
  consumer elasticity in the only continuous silicon profile, which is nearly a
  full frame period of slack.

**Finding F-BW-3.** The 32 KiB SRAM budget has **zero slack** once the mandated
8 KiB reserve is honoured. Any new on-chip memory consumer discovered later —
descriptor tables, a second DMA channel's state, an egress double buffer — has no
home without either consuming the reserve or reducing the ring. This is not a
defect, but it should be an explicit input to the microarchitecture story rather
than a surprise. Escalated as **OI-7**.

### 7.2 Fallback ordering if the SRAM macro is larger than assumed

If OI-1 shows the selected macro exceeds the placeholder area, the pre-agreed
lever is to reduce `RING_BYTES` (ARCH-PPA-001 §3). Quantified consequence:

| Ring size | Elasticity at peak | Elasticity at Profile B rate | Consequence |
| --- | --- | --- | --- |
| 16 KiB → 8 KiB | 655.36 → 327.68 µs | 28.43 → 14.21 ms | Acceptable. Still 14 ms of consumer elasticity, ~7× a line period of DMA elasticity. |
| 8 KiB → 4 KiB | 327.68 → 163.84 µs | 14.21 → 7.10 ms | Acceptable but marginal for Profile A: `SLICE_LIMIT` drops to 3.2 lines, which weakens the full-rate slice demonstration. |
| Below 4 KiB | — | — | **Not recommended.** Below 4 KiB the ring holds fewer than 3.2 lines and the bounded-slice demonstration loses its meaning. |

Note that reducing the ring does **not** relax the FIFO deadline: the deadline is
set by the FIFO, whose depth is independent of `RING_BYTES`.

## 8. Overflow and drop behaviour — quantified conditions

The *policy* is fixed by REQ-BUF-003 and ADR-0001 §5.2. What this record adds is
the **quantified condition** under which each overflow can actually occur, and the
quantified cost when it does.

| Overflow point | Occurs when | Threshold value `[CALC]` | Policy | Status / interrupt |
| --- | --- | --- | --- | --- |
| **CDC FIFO** | DMA grant latency exceeds the starvation tolerance from the drain-request threshold | **> 4.32 µs** (216 `clk_core` cycles at 50 MHz), against a budgeted 1.20 µs | Drop remainder of frame; resync at next `vid_vsync` | `ERR.FIFO_OVF` (sticky, W1C), `fifo_ovf_count`, `vfe_fifo_ovf` |
| **SRAM ring** | Consumer fails to drain for longer than the ring elasticity | **> 28.43 ms** in Profile B; **> 655.36 µs** at peak ingress | **Drop-newest**: write pointer never advances past the read pointer; drop remainder of frame; resync | `ERR.RING_OVF` (sticky, W1C), `ring_ovf_count`, `dma_ring_ovf` |
| **Bounded slice complete** | `SLICE_LIMIT` bytes written in single-shot mode | ≤ `RING_BYTES` = 16,384 B ⇒ ≤ 12.8 lines | **Normal completion**, not an error | `STATUS.SLICE_DONE`, `dma_slice_done` |

### 8.1 Quantified cost of a drop

| Quantity | Worst case | Basis |
| --- | --- | --- |
| Payload discarded per drop event | up to 614,400 B (one full frame) | Drop granularity is a whole frame (Q10) |
| Time to recovery | ≤ 31.98 ms (one frame period at 25 MHz pclk) | Resync at the next `vid_vsync` |
| Frames lost per event | 1 | `frames_dropped` increments once per dropped frame, not once per error |
| Host intervention required | **None** | Automatic resync (REQ-VID-008) |

### 8.2 Properties that the arithmetic must not break

1. **Frame granularity.** Drops always discard to the end of the current frame, so
   a consumer never sees a torn or spliced frame. The ring's in-buffer content is
   therefore always a contiguous valid byte run, with any discontinuity aligned to
   a frame boundary.
2. **No sensor backpressure.** There is no flow-control signal to the sensor
   (REQ-VID-008), so overflow is the *only* available response to a service
   failure. This is why the service margin in §6.3 matters more than it would in a
   design that could stall its source.
3. **Drop-newest, never overwrite.** The hardware write pointer never advances past
   the consumer read pointer, so an overflow never destroys data the consumer has
   not yet read.
4. **Observability.** Every condition sets a sticky W1C status bit, increments a
   saturating counter, and can raise an interrupt. Saturation is reported by
   `CNT.CNT_SAT` rather than wrapping silently.
5. **Bounded completion is not an error.** Reaching `SLICE_LIMIT` sets
   `SLICE_DONE` and must never set `RING_OVF` (assertion A13).

Traceability: REQ-BUF-003, REQ-VID-007, REQ-VID-008, REQ-VID-010, REQ-DMA-009.

## 9. Results linked to affected requirements

| Result | Value | Affected requirements | Effect on the requirement |
| --- | --- | --- | --- |
| Active frame memory | 614,400 B (600 KiB) | REQ-VID-005, REQ-BUF-001, REQ-BUF-002 | Confirms that on-chip frame storage is impossible; confirms the limited-streaming model |
| Total frame memory at pin rate | 799,680 B | REQ-VID-006 | Establishes the 23.2 % qualification overhead |
| Payload efficiency | 76.9 % | REQ-VID-006 | Quantifies blanking overhead for BFM defaults |
| Peak ingress, worst case | 25.00 MB/s | REQ-VID-006, REQ-BUF-005 | **Revises** the published 24 MB/s peak to the timed-maximum value |
| Line-average payload rate, worst case | 20.41 MB/s | REQ-BUF-005, REQ-DMA-001 | **Revises** the sustained DMA requirement upward from 19.6 MB/s |
| Frame-average payload rate | 19.21 MB/s worst case | REQ-VID-006 | Confirms the 18.43 MB/s nominal figure; flags it as the wrong quantity for service sizing |
| FIFO usable capacity | 124 B worst case | REQ-BUF-002 | Adds a conservative usable-depth assumption |
| FIFO drain deadline | 4.96 µs | REQ-BUF-005 | **Revises** the published 5.33 µs downward by 7 % |
| Ring elasticity | 655.36 µs at peak; 28.43 ms in Profile B | REQ-BUF-002 | Confirms 16 KiB is sufficient elasticity |
| Ring depth | 12.8 lines, 2.7 % of a frame | REQ-BUF-002 | Confirms "no complete frame resident" |
| Frame-buffer over-budget ratio | 18.75× / 37.50× | REQ-BUF-001, REQ-SCP-002 | Confirms the rejection of B1/B2/B3 in ADR-0001 §2.3 |
| SRAM allocation | 32,768 B allocated of 32,768 B | REQ-PPA-003 | Confirms the budget closes — with **zero slack** (F-BW-3, OI-7) |
| Largest safe ring | 16,384 B | REQ-BUF-002, REQ-PPA-003 | Confirms the selected value is the maximum, not an arbitrary choice |
| Peak FIFO ingress = `pclk ÷ hDec` | Structural | REQ-BUF-004 | **New**: vertical and frame decimation do not reduce the peak; only pclk and horizontal decimation do |
| FIFO overflow condition | grant latency > 4.32 µs | REQ-BUF-003, REQ-BUF-005 | Makes the overflow condition measurable |
| Ring overflow condition | consumer stall > 28.43 ms (Profile B) | REQ-BUF-003 | Makes the overflow condition measurable |
| Drop cost | ≤ 614,400 B, ≤ 31.98 ms to recovery | REQ-VID-008 | Quantifies the accepted consequence |

### 9.1 SRS linkage caveat

> The SRS baseline is **not present in this repository**. The `REQ-*` identifiers
> used above are the **provisional allocations** made by the prior story and
> recorded in
> [REQ-REG-001](../requirements/requirement-register-and-traceability.md), which
> states that they must be merged into and renumbered against the SRS before
> Architecture Freeze (**OI-3**). The linkage in §9 is therefore linkage to the
> provisional register, not to an approved SRS, and it must be re-verified when
> the SRS is imported. No claim is made that these requirements have been
> reviewed or approved.

## 10. Structural result worth carrying forward

**Peak FIFO ingress depends only on `vid_pclk` and horizontal decimation:**

```
peakFifoIngress = vid_pclk ÷ hDec        [F15]
```

Vertical and frame decimation discard whole lines and whole frames, so they
reduce the *sustained* rate but leave the *peak* untouched. Profile B, despite
running at 0.576 MB/s sustained, still presents **6.00 MB/s** peak to the FIFO.

Consequences:

1. The FIFO and the DMA service deadline must be sized for the **worst peak across
   all profiles (25.00 MB/s)**, not for the worst sustained rate.
2. Decimation is **not** a valid mitigation for a FIFO overflow problem unless it
   is *horizontal* decimation.
3. If the FIFO deadline ever needs relaxing, the levers are, in order: lower
   `vid_pclk`, enable horizontal decimation, deepen the FIFO. Vertical and frame
   decimation are ineffective for this purpose.

This is recorded because it is the kind of result that is easy to get wrong when
reasoning from average bandwidth alone.
