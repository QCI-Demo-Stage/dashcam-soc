# ADR-0001 — Video input interface, pixel format, and on-chip buffer strategy

| Field | Value |
| --- | --- |
| ADR ID | ADR-0001 |
| Status | **Proposed** (awaiting Architecture Freeze gate approval) |
| Story task | `57bc6886-257d-4c12-92e0-abb998857ca1` — Evaluate and select the video input and buffer strategy |
| Decision owner | Architecture owner (human) — this ADR records analysis and a recommendation; approval is a human gate action |
| Related | [ADR-0002](ADR-0002-control-bus-peripheral-and-clock-baseline.md), [operating-assumptions-baseline.md](../operating-assumptions-baseline.md), [video-input-timing-contract.md](../interface-contracts/video-input-timing-contract.md) |
| Requirements created | REQ-VID-001 … REQ-VID-010, REQ-BUF-001 … REQ-BUF-006, REQ-SCP-001 … REQ-SCP-003 |

## 1. Context

The project must demonstrate a video-capture SoC through an open-source ASIC
flow onto an open PDK, ending in a GDSII database. Two structural constraints
dominate the video subsystem:

- **No external memory.** There is no DDR/LPDDR controller and no external PHY,
  so a full frame buffer cannot live off chip. The available on-chip SRAM is
  measured in tens of kibibytes, while a single VGA RGB565 frame is 600 KiB.
- **No hardened camera PHY.** An open PDK does not provide a qualified MIPI D-PHY
  hard macro, and this project excludes analog/mixed-signal design, so any
  differential, DDR, or source-terminated serial receiver is out of reach.

Therefore the video input must be an all-digital, single-ended,
single-data-rate, source-synchronous parallel interface, and the buffering
strategy must be a *limited streaming* model rather than frame storage.

## 2. Candidate comparison

Candidates were compared on implementation complexity, on-chip memory demand,
throughput fit, and verification impact. "Complexity" is scored relative to the
selected option (1 = lowest).

### 2.1 Input interface candidates

| # | Candidate | Complexity | Analog / PHY content | Open-PDK feasible | Verification impact | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| I1 | **8-bit parallel DVP (`pclk`/`vsync`/`href`/`data[7:0]`)** | 1 | None | Yes | Low — clocked byte stream, directly drivable from a testbench BFM; golden model is a byte-order transform | **Selected** |
| I2 | 16-bit parallel DVP (one pixel per clock) | 1.2 | None | Yes — but 8 extra pads | Low | Rejected — doubles video pad count for no functional gain at 30 fps; 8-bit halves pad pressure and matches common sensor default |
| I3 | BT.656 embedded-sync 8-bit (SAV/EAV codes, no sync pins) | 2.5 | None | Yes | Medium — sync-code detection FSM, error-correction of protection bits, more corner cases | Rejected — saves 2 pads at the cost of a sync-code decoder and interlace semantics the project does not need |
| I4 | MIPI CSI-2 over a hardened D-PHY macro | 9 | High (differential receiver, HS/LP detection, termination) | **No** — no such macro in the open PDK | Very high — needs PHY behavioural models, lane alignment, ECC/CRC checking, protocol VIP | **Rejected — see §3** |
| I5 | MIPI CSI-2 protocol layer with a soft/emulated LVDS deserializer | 7 | High (still needs a differential input and ~4× clocking) | No — requires DDR sampling and clock multiplication that the flow cannot close or verify | High | **Rejected — see §3** |
| I6 | Purely abstract transaction-level input (no pin-level protocol; TB writes pixels into a register/FIFO) | 0.5 | None | Yes | Lowest, but hollow — no pin-level timing, no CDC, no real qualification logic, so the demonstrated design would not represent a sensor-facing SoC | Rejected as the *primary* interface; retained conceptually as the TB driving method for I1 |
| I7 | Sub-LVDS / HiSPi serial sensor interface | 8 | High | No | High | Rejected — same PHY blocker as I4/I5 |

**Selected: I1**, with I6's benefit obtained for free — the same pin-level
contract is driven by a testbench BFM, so there is exactly **one** RTL input path
and no "simulation-only" mode to maintain (REQ-VID-001, REQ-VID-002).

### 2.2 Pixel format candidates

| # | Candidate | Bytes/pixel | On-chip demand per line (640 px) | Processing required | Outcome |
| --- | --- | --- | --- | --- | --- |
| F1 | **RGB565** | 2 | 1280 B | Byte-pair assembly only | **Selected** — display-ready, no ISP, the common DVP default |
| F2 | Y8 (greyscale / raw 8-bit) | 1 | 640 B | None | Rejected for baseline — halves bandwidth but is either raw Bayer (needs demosaic = ISP, excluded) or a sensor-specific mono mode; kept as a *parameter-compatible* future option (`VID_BYTES_PER_PIXEL = 1`) but with no verification commitment in this baseline |
| F3 | YUV422 (UYVY) | 2 | 1280 B | Colour-space conversion for display | Rejected — same bandwidth as RGB565 plus a conversion step nobody in this scope consumes |
| F4 | RGB888 | 3 (2 clocks + pad) | 1920 B | Sensor-side interpolation | Rejected — 1.5× bandwidth and memory for no added demonstration value |
| F5 | Raw Bayer 10/12-bit | 1.25–1.5 | 800–960 B | Full ISP (demosaic, AWB, AE, gamma) — **excluded scope** | Rejected — pulls a production ISP into scope |

**Selected: F1 (RGB565, high byte first)** — REQ-VID-004.

### 2.3 Buffering / streaming candidates

Frame size reference: 640 × 480 × 2 B = **614,400 B = 600 KiB per frame**.

| # | Candidate | On-chip memory demand | Throughput fit | Verification impact | Outcome |
| --- | --- | --- | --- | --- | --- |
| B1 | Full single frame buffer on chip | 600 KiB | Fine | Low | **Rejected — 19× the ≤ 32 KiB budget; not implementable on the available SRAM area** |
| B2 | Double-buffered frames on chip | 1200 KiB | Fine | Low | Rejected — 38× budget |
| B3 | Frame buffer in external DDR | 0 on chip, needs DDR controller + PHY + training | Fine | Very high (memory-model, training, calibration) | **Rejected — see §3** |
| B4 | Full-line buffering, N lines deep (N = 8) | 10 KiB | Fine | Medium | Viable, but pushes real buffering into the video block and duplicates the SRAM already needed for the data-movement path |
| B5 | **Two-stage limited streaming: small async CDC FIFO (128 B) + ring buffer in shared on-chip SRAM (≤ 16 KiB)** | 16 KiB SRAM + ~128 B of flops | Meets ingress with ~5× bus headroom `[CALC]` | Medium — needs a ring-pointer model and overflow scenarios, both of which are required regardless | **Selected** |
| B6 | Pure streaming, zero elasticity (pixel → peripheral directly) | ~0 | Fails — any consumer stall corrupts the stream; SPI egress is ~12× slower than ingress | Low | Rejected — no service margin, no ability to demonstrate DMA/memory subsystem |
| B7 | Region-of-interest window only (e.g. 160 × 120 stored) | 38 KiB | Fine | Medium | Rejected as the *storage* model, but ROI/decimation is adopted as a **rate-matching control** on top of B5 (REQ-BUF-004) |

**Selected: B5 with B7's decimation controls** — REQ-BUF-002, REQ-BUF-004.

## 3. Explicit rejections (recorded as scope exclusions)

### REQ-SCP-001 — Hardened MIPI CSI-2 is excluded

A hardened MIPI CSI-2 D-PHY receiver is **explicitly rejected** for this
reference SoC because:

1. The selected open PDK provides no qualified D-PHY hard macro, and this project
   excludes analog/mixed-signal design (REQ-FLW-003), so the PHY could neither be
   licensed nor designed within scope.
2. A D-PHY requires differential receivers with LP/HS mode detection, on-die
   termination, and multi-hundred-Mbps DDR sampling — none of which the open
   digital flow can implement, time, or sign off.
3. The CSI-2 protocol layer alone (lane merging, ECC on packet headers, CRC on
   payloads, virtual channels, data-type demux) would add protocol verification
   effort comparable to the rest of the SoC.

Consequence: any future MIPI support requires a change request with impact
analysis covering PDK/IP sourcing, analog design scope, and verification effort.
No RTL, pin, register, or documentation placeholder for MIPI is created.

### REQ-SCP-002 — External DDR / any external memory is excluded

External DDR/LPDDR memory and its controller are **explicitly rejected** because:

1. A DDR PHY is analog/mixed-signal content with write-leveling and read-training
   requirements, unavailable in the open PDK.
2. The pad count, power delivery, and package/board work exceed project scope.
3. The controller and its verification (memory models, refresh, banking,
   scheduling) would dominate the schedule.

Consequence: **all** video buffering is on chip, which is precisely why the
limited-streaming model in §4 is mandatory rather than a convenience.

### REQ-SCP-003 — Production ISP is excluded

No demosaic, auto-white-balance, auto-exposure, gamma, lens-shading, noise
reduction, sharpening, or compression is implemented. The only pixel-domain
operations are **byte-pair assembly** and **skip-based decimation**
(REQ-BUF-004). Sensor exposure/gain configuration is a host-driven I2C register
sequence, not an on-chip control loop.

## 4. Selected mode — specification for RTL and testbench contract creation

The pin-level timing, polarity configuration, byte-order, error taxonomy, and
testbench BFM obligations are specified normatively in
[video-input-timing-contract.md](../interface-contracts/video-input-timing-contract.md).
Summary of the RTL-relevant selection:

### 4.1 Pins (video front end, VFE)

| Signal | Dir | Width | Domain | Description |
| --- | --- | --- | --- | --- |
| `vid_pclk` | in | 1 | — | Sensor pixel-byte clock, ≤ 25 MHz, defines `clk_pix` |
| `vid_vsync` | in | 1 | `clk_pix` | Frame delimiter, configurable polarity |
| `vid_href` | in | 1 | `clk_pix` | Line/data-valid qualifier, configurable polarity |
| `vid_data[7:0]` | in | 8 | `clk_pix` | Pixel byte, sampled on the configured `vid_pclk` edge |
| `vid_xclk_en` | out | 1 | `clk_core` | Optional sensor clock-enable / reset-release strap output (GPIO-shared, see ADR-0002) |

No output pixel clock is generated on chip; the sensor is the clock source
(REQ-CLK-002).

### 4.2 Parameters (elaboration-time)

| Parameter | Baseline | Legal range | Purpose |
| --- | --- | --- | --- |
| `VID_WIDTH` | 640 | 8 … 1024 | Active pixels per line |
| `VID_HEIGHT` | 480 | 8 … 1024 | Active lines per frame |
| `VID_BYTES_PER_PIXEL` | 2 | 1, 2 | RGB565 = 2 (baseline); 1 reserved, unverified |
| `VFE_FIFO_DEPTH` | 32 | 8 … 64 | Async CDC FIFO depth in 32-bit words |
| `RING_BYTES` | 16384 | 4096 … 16384 | Ring-buffer size in on-chip SRAM |

Regressions use reduced geometry (e.g. `VID_WIDTH = 64`, `VID_HEIGHT = 48`) so
that whole-frame tests run in seconds; the pin-level contract is geometry
independent (REQ-VID-005).

### 4.3 Datapath structure

```
vid_data[7:0] ──► byte-pair      ──► 32-bit    ──► async FIFO  ──► DMA ──► ring buffer
  @clk_pix       assembler           packer        32 × 32 b        (Wishbone   ≤16 KiB
                 (RGB565)            (2 px/word)   clk_pix→clk_core  master M1)  in SRAM
                                                                                    │
                                                              consumer ◄────────────┘
                                                     (SPI egress DMA, or host read
                                                      via the UART bus bridge)
```

- Byte-pair assembler produces a 16-bit RGB565 pixel: **first byte after `href`
  assertion is the high byte** (REQ-VID-004).
- Two pixels are packed into one 32-bit word (first pixel in `[15:0]`) so the
  bus and SRAM are accessed at 32-bit width (REQ-BUF-005).
- The async FIFO is the **only** `clk_pix` → `clk_core` data crossing (CDC-1,
  REQ-VID-009). Gray-coded pointers, 2-flop pointer synchronizers, no
  combinational path between domains.
- The ring buffer is a byte-addressed circular region in shared SRAM with
  `RING_BASE`, `RING_BYTES`, write pointer (hardware) and read pointer
  (consumer/host). **No frame is ever fully resident** (REQ-BUF-002).

### 4.4 Operating profiles (service assumptions)

| Profile | Purpose | Geometry / rate | Consumer | Sustainable? |
| --- | --- | --- | --- | --- |
| **A — Full-rate slice capture (single shot)** | Demonstrate full-rate ingress timing in silicon without a fast sink | 640 × 480 RGB565 @ 30 fps input timing; capture armed for one frame; DMA stops cleanly when `SLICE_LIMIT` bytes (≤ `RING_BYTES`, ≈ 12.8 lines at 16 KiB) have been written | Host reads the slice out afterwards over the UART bridge or SPI | Yes — bounded by construction; terminates with `SLICE_DONE` status, **not** an error |
| **B — Continuous decimated streaming** | Continuous end-to-end demonstration | H ÷ 4, V ÷ 4 → 160 × 120, frame-skip ÷ 2 → 15 fps ⇒ 0.576 MB/s `[CALC]` | SPI master egress at 12.5 Mb/s = 1.5625 MB/s `[CALC]` | Yes — 37 % link utilization; zero drops expected |
| **B′ — Continuous decimated, stress** | Margin probe | 160 × 120 @ 30 fps ⇒ 1.152 MB/s `[CALC]` | SPI egress 1.5625 MB/s | Marginal — 74 % link utilization before protocol overhead; used to exercise the near-overflow region |
| **C — Simulation full-frame streaming** | Functional/coverage verification and golden-model comparison | 640 × 480 @ 30 fps, continuous | Testbench memory-sink model draining ≥ 19.6 MB/s | Yes in simulation only |

**Honest limitation, recorded deliberately:** in silicon there is no egress path
capable of 18.4 MB/s, so *continuous* full-rate capture is not sustainable and is
not claimed. Full-rate operation is demonstrated as Profile A (bounded slice) and
Profile C (simulation). Continuous operation is demonstrated decimated
(Profile B). This is a direct, accepted consequence of excluding external memory
and high-speed egress (REQ-BUF-006).

## 5. Frame/line validity, overflow, drop, and status assumptions

Normative field-level detail is in the timing contract; the assumptions are:

### 5.1 Validity

| Rule | Behaviour | Status flag |
| --- | --- | --- |
| Frame start | Leading edge of `vid_vsync` (per configured polarity) resets the line counter and, if the capture engine is armed/enabled, starts a frame | `FRAME_ACTIVE` |
| Line start | `vid_href` assertion begins a line; byte counter cleared | — |
| Pixel qualification | A byte is accepted only while `vid_href` is asserted, on the configured active edge of `vid_pclk`, inside an active frame | — |
| Short line | `href` deasserts before `2 × VID_WIDTH` bytes | `LINE_LEN_ERR` (frame-fatal) |
| Long line | Bytes beyond `2 × VID_WIDTH` in one line are **discarded** (never written) | `LINE_LEN_ERR` (frame-fatal) |
| Odd byte count in a line | Trailing unpaired byte is discarded | `PIX_ALIGN_ERR` (frame-fatal) |
| Line-count mismatch | Active lines at frame end ≠ `VID_HEIGHT` | `FRAME_LEN_ERR` (frame-fatal) |
| `href` during vertical blanking | Line is ignored | `PROTOCOL_ERR` (frame-fatal) |
| Minimum blanking | ≥ 4 idle `vid_pclk` between lines, ≥ 16 `vid_pclk` `vsync` assertion | Assertion-checked in simulation; `PROTOCOL_ERR` in RTL |

"Frame-fatal" means: the remainder of the frame is dropped, the frame is **not**
reported as complete, and the front end enters `RESYNC` until the next frame
start. **A partially valid frame is never presented as valid** — drop granularity
is a whole frame (REQ-VID-007, REQ-VID-008).

### 5.2 Overflow and drop policy

There is **no backpressure path to the sensor**: a real image sensor cannot be
stalled, and the interface has no ready/flow-control signal (REQ-VID-008). Two
overflow points therefore exist:

| Overflow point | Cause | Policy | Status |
| --- | --- | --- | --- |
| Async CDC FIFO (128 B) | DMA did not drain within the FIFO's 5.33 µs peak-rate tolerance `[CALC]` — i.e. bus starvation or arbitration failure | Drop remainder of frame, resync at next frame start | `FIFO_OVF` (sticky, W1C) + `fifo_ovf_count` |
| SRAM ring buffer (≤ 16 KiB) | Consumer/host too slow — service assumption of §4.4 violated | **Drop-newest**: never overwrite unread data; drop remainder of frame, resync at next frame start | `RING_OVF` (sticky, W1C) + `ring_ovf_count` |

Common properties of the drop policy:

1. **Frame granularity.** Drops always discard to the end of the current frame,
   so the consumer never sees a torn or spliced frame.
2. **Self-recovery.** No host intervention is required to resume: capture
   restarts automatically at the next `vid_vsync` frame start (subject to the
   arm/enable mode). Status bits remain sticky until cleared so the event is
   never lost.
3. **Observability.** `frames_captured`, `frames_dropped`, `fifo_ovf_count`,
   `ring_ovf_count`, and `line_err_count` are saturating counters (≥ 8 bits) —
   saturation is reported by a `CNT_SAT` flag rather than silently wrapping.
4. **Interrupts.** Each condition has an enableable interrupt
   (`vfe_fifo_ovf`, `dma_ring_ovf`, `vfe_err`) per the allocation in ADR-0002.
5. **Deterministic single-shot exit.** In Profile A, reaching `SLICE_LIMIT` is a
   *normal* completion (`SLICE_DONE`), distinct from `RING_OVF`, so a bounded
   capture is never misreported as an error (REQ-BUF-003, REQ-VID-010).

## 6. Quantified service and buffer analysis

All figures below are `[CALC]` — arithmetic from the stated geometry and clocks,
reproducible from the formulas given.

Assumed DVP frame timing (typical of parallel VGA sensors, and the value the
testbench BFM will default to):

| Quantity | Formula | Value |
| --- | --- | --- |
| Active bytes per line | `VID_WIDTH × 2` | 1,280 B |
| Total line period | active + 288 blanking `vid_pclk` | 1,568 `vid_pclk` |
| Lines per frame | `VID_HEIGHT` + 30 blanking | 510 |
| Clocks per frame | 1,568 × 510 | 799,680 |
| Frame rate at 24 MHz | 24 × 10⁶ ÷ 799,680 | **30.0 fps** |
| Frame period | — | 33.3 ms |
| Line period | 1,568 ÷ 24 × 10⁶ | 65.3 µs |
| Bytes per frame | 640 × 480 × 2 | 614,400 B (600 KiB) |
| Average ingress rate | 614,400 × 30 | **18.43 MB/s** (147.5 Mb/s) |
| Peak ingress rate (active line) | 1 B per `vid_pclk` at 24 MHz | **24 MB/s** |

Service margin on the core side (`clk_core` = 50 MHz, 32-bit Wishbone classic):

| Quantity | Formula | Value |
| --- | --- | --- |
| Words to move per line | 1,280 B ÷ 4 | 320 words |
| Core cycles available per line | 65.3 µs × 50 MHz | 3,266 cycles |
| Cycles consumed (2 cycles/word worst case) | 320 × 2 | 640 cycles |
| **Bus occupancy for video DMA** | 640 ÷ 3,266 | **≈ 20 %** |
| Headroom vs. requirement | 100 MB/s capability ÷ 19.6 MB/s need | **≈ 5×** |
| Required sustained DMA rate | 1,280 B ÷ 65.3 µs | 19.6 MB/s |

Buffer elasticity:

| Buffer | Size | Fill time at peak (24 MB/s) | Fill time at average (18.43 MB/s) |
| --- | --- | --- | --- |
| Async CDC FIFO | 128 B (32 × 32 b) | **5.33 µs** (267 core cycles) — the DMA arbitration deadline | 6.9 µs |
| SRAM ring | 16,384 B (12.8 active lines, 2.7 % of a frame) | **683 µs** | 889 µs |
| SRAM ring, Profile B rate (0.576 MB/s) | 16,384 B | — | **28.4 ms** |

Conclusions used as requirements:

- REQ-BUF-005: the interconnect and DMA shall guarantee video-DMA service such
  that the CDC FIFO cannot exceed its 5.33 µs drain deadline under worst-case
  arbitration; the ≈ 20 % occupancy figure makes fixed-priority DMA-over-host
  arbitration sufficient (see ADR-0002).
- REQ-BUF-002: 16 KiB is sufficient elasticity (≥ 683 µs) for every declared
  profile while remaining inside the ≤ 32 KiB total SRAM budget.
- REQ-BUF-006: continuous full-rate capture is out of the achievable envelope in
  silicon and is not claimed.

## 7. Decision

**Selected:**

1. 8-bit parallel DVP-style video input (`vid_pclk`, `vid_vsync`, `vid_href`,
   `vid_data[7:0]`), all-digital, source-synchronous, with configurable sync
   polarities and sampling edge — and with the identical pin-level contract
   driven by a testbench video-source BFM, so there is one RTL path only.
2. RGB565, 2 bytes per pixel, high byte first.
3. 640 × 480 active at 30 fps nominal, `vid_pclk` ≤ 25 MHz, parameterized
   geometry for regression speed.
4. Limited streaming: 128 B asynchronous CDC FIFO + ≤ 16 KiB on-chip SRAM ring
   buffer, with skip-based horizontal/vertical/frame decimation for rate
   matching. No whole-frame storage, on chip or off chip.
5. No sensor backpressure; frame-granular drop with sticky status, saturating
   counters, interrupts, automatic resync at the next frame start; drop-newest
   ring policy; bounded single-shot slice capture reported as normal completion.
6. Hardened MIPI CSI-2, any MIPI/LVDS PHY, external DDR, and any production ISP
   function are explicitly rejected and excluded.

**Consequences:**

- Positive: no analog content, no external memory, small SRAM footprint, a
  verification contract that a simple BFM can drive, ≈ 5× bus headroom, and a
  clean single-path RTL structure.
- Negative / accepted: only decimated continuous streaming is demonstrable in
  silicon; no torn-frame recovery granularity finer than a frame; the design is
  not representative of a modern MIPI-based camera SoC front end, and this must
  be stated in the final documentation rather than glossed over.

**Requirement IDs created:** REQ-VID-001 … REQ-VID-010, REQ-BUF-001 …
REQ-BUF-006, REQ-SCP-001 … REQ-SCP-003 — defined in
[requirement-register-and-traceability.md](../../requirements/requirement-register-and-traceability.md).
