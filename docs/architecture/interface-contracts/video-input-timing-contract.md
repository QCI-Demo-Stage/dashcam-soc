# Video input timing and pixel-qualification contract (VFE)

| Field | Value |
| --- | --- |
| Document ID | ARCH-ICD-VID-001 |
| Version | 0.1 |
| Status | **Proposed** (awaiting Architecture Freeze gate approval) |
| Derived from | [ADR-0001](../adr/ADR-0001-video-input-interface-and-buffer-strategy.md) |
| Purpose | Normative pin-level contract for RTL implementation **and** for the testbench video-source BFM / checker. One contract, one RTL path. |
| Requirements | REQ-VID-001 … REQ-VID-010, REQ-BUF-002 … REQ-BUF-006 |

Register offsets are **not** fixed by this document; the authoritative address and
bit-field map is owned by the top-level architecture document. Field *names* and
*semantics* below are normative so that RTL, testbench, and host scripts agree.

## 1. Pins

| Signal | Dir | Width | Domain | Contract |
| --- | --- | --- | --- | --- |
| `vid_pclk` | in | 1 | — | Free-running pixel-byte clock from the sensor. ≤ 25 MHz (24 MHz nominal). Duty cycle 40–60 %. Defines `clk_pix`. Must be running before capture is enabled and must not be stopped mid-frame. |
| `vid_vsync` | in | 1 | `clk_pix` | Frame delimiter. Polarity configurable (`CFG.VSYNC_POL`). Asserted for ≥ 16 `vid_pclk`. |
| `vid_href` | in | 1 | `clk_pix` | Line / data-valid qualifier. Polarity configurable (`CFG.HREF_POL`). Asserted only during active lines. |
| `vid_data[7:0]` | in | 8 | `clk_pix` | Pixel byte. Must be stable around the configured active `vid_pclk` edge (`CFG.PCLK_EDGE`). Value is a don't-care while `vid_href` is deasserted. |

The SoC provides **no** clock to the sensor and **no** flow control back to the
sensor. `vid_xclk_en` (a GPIO-shared output) may gate an external oscillator or
release the sensor's reset, but it is not part of the pixel-timing contract.

## 2. Configuration of qualification semantics

| Field | Values | Meaning |
| --- | --- | --- |
| `CFG.VSYNC_POL` | 0 = active high, 1 = active low | Selects the assertion level of `vid_vsync` |
| `CFG.HREF_POL` | 0 = active high, 1 = active low | Selects the assertion level of `vid_href` |
| `CFG.PCLK_EDGE` | 0 = rising, 1 = falling | Selects the `vid_pclk` edge on which `vid_data`/`vid_href`/`vid_vsync` are sampled |
| `CFG.WIDTH` | 8 … 1024 | Expected active pixels per line (defaults to `VID_WIDTH` = 640) |
| `CFG.HEIGHT` | 8 … 1024 | Expected active lines per frame (defaults to `VID_HEIGHT` = 480) |
| `CFG.HDEC` | 0,1,2,3 ⇒ ÷1,÷2,÷4,÷8 | Horizontal pixel-skip decimation |
| `CFG.VDEC` | 0,1,2,3 ⇒ ÷1,÷2,÷4,÷8 | Vertical line-skip decimation |
| `CFG.FDEC` | 0,1,2,3 ⇒ ÷1,÷2,÷4,÷8 | Frame-skip decimation |
| `CFG.MODE` | 0 = continuous, 1 = single-shot slice | Selects Profile B/C (continuous) or Profile A (bounded slice) behaviour |
| `CTRL.ENABLE` | 0/1 | Enables the front end. Configuration fields are quasi-static: they may be written **only** while `ENABLE = 0` (CDC-2 rule) |
| `CTRL.ARM` | write-1 | Arms capture; capture begins at the **next** frame start, never mid-frame |

Decimation is **skip-only** — pixels and lines are discarded, never filtered or
averaged (no ISP; REQ-SCP-003). Horizontal decimation keeps the first pixel of
each group of `2^HDEC`; vertical decimation keeps the first line of each group;
frame decimation keeps the first frame of each group.

## 3. Frame timing

### 3.1 Reference timing (BFM default, baseline geometry)

| Quantity | Value |
| --- | --- |
| `vid_pclk` | 24 MHz |
| Active bytes per line | 1,280 (640 px × 2 B) |
| Horizontal blanking | 288 `vid_pclk` |
| Total line | 1,568 `vid_pclk` = 65.3 µs |
| Active lines | 480 |
| Vertical blanking | 30 lines |
| Total frame | 799,680 `vid_pclk` = 33.3 ms ⇒ 30.0 fps |

The RTL must **not** depend on these blanking numbers; it depends only on the
qualification rules of §4. The numbers exist so that the BFM has a realistic
default and so that the bandwidth arithmetic in ADR-0001 §6 is reproducible.

### 3.2 Waveform (active-high polarities, rising-edge sampling)

```
                 ┌───────────────── frame N ─────────────────┐
vid_vsync   ──┐                                              ┌──┐
              └──────────────────────────────────────────────┘  └──   (assert ≥ 16 pclk)
                 │
                 │  ◄── vertical blanking ──►│◄──── active lines ────►│◄─ v-blank ─►
                                             │
vid_href    ─────────────────────────────────┐   ┌─────┐   ┌─────┐
                                             └───┘     └───┘     └───────
                                              line 0    line 1    line 2
                                             ◄1280B►◄h-blank►
                                              ≥ 4 idle pclk between lines

vid_pclk    ┐ ┌─┐ ┌─┐ ┌─┐ ┌─┐ ┌─┐ ┌─┐ ┌─┐ ┌─┐ ┌
            └─┘ └─┘ └─┘ └─┘ └─┘ └─┘ └─┘ └─┘ └─┘
                 ▲   ▲   ▲   ▲
vid_data    ─────┬───┬───┬───┬───┬───┬───┬───┬──
                 │ H0│ L0│ H1│ L1│ H2│ L2│...│      H = high byte, L = low byte
                 └───┴───┴───┴───┴───┴───┴───┴──      of consecutive RGB565 pixels
```

### 3.3 Pixel byte order (RGB565)

| Byte | Bits | Content |
| --- | --- | --- |
| First byte after `href` assertion (H) | `[7:3]` | `R[4:0]` |
| | `[2:0]` | `G[5:3]` |
| Second byte (L) | `[7:5]` | `G[2:0]` |
| | `[4:0]` | `B[4:0]` |

Assembled pixel: `pixel[15:0] = {H[7:0], L[7:0]}`, i.e.
`{R[4:0], G[5:0], B[4:0]}`.

Word packing to the bus/SRAM: two consecutive pixels per 32-bit word, the
earlier pixel in `[15:0]`, the later in `[31:16]` (little-endian pixel order
within the word). A line with an odd pixel count after decimation flushes a
half-populated final word with the unused half written as zero, and sets
`STATUS.ODD_TAIL` (informational, not an error).

## 4. Qualification rules (normative)

| Rule | Condition | Required behaviour |
| --- | --- | --- |
| Q1 | Leading edge of `vid_vsync` (per `VSYNC_POL`) | Frame boundary. Reset line counter and byte counter. If `ARM`/`ENABLE` allow, and frame-skip does not skip this frame, enter `CAPTURE`. |
| Q2 | `vid_href` asserted inside an active frame | Line active. Accept one byte per configured `vid_pclk` edge. |
| Q3 | Byte accepted | Assemble into a pixel (2 bytes), apply horizontal decimation, pack into 32-bit words, push to the CDC FIFO. |
| Q4 | `vid_href` deasserted | End of line. Increment line counter, apply vertical decimation to the *next* line, emit an end-of-line marker into the FIFO. |
| Q5 | `vid_href` asserted while the frame is in vertical blanking (i.e. before the first expected active line or after `CFG.HEIGHT` lines) | Ignore the line's data and raise `PROTOCOL_ERR` (frame-fatal). |
| Q6 | Byte count of a line `< 2 × CFG.WIDTH` at `href` deassertion | `LINE_LEN_ERR` (frame-fatal, short line). |
| Q7 | Byte count of a line reaches `2 × CFG.WIDTH` while `href` is still asserted | Discard all further bytes of that line (never write them) and raise `LINE_LEN_ERR` (frame-fatal, long line). |
| Q8 | Line byte count is odd at `href` deassertion | Discard the unpaired trailing byte and raise `PIX_ALIGN_ERR` (frame-fatal). |
| Q9 | Active line count at frame end ≠ `CFG.HEIGHT` | `FRAME_LEN_ERR` (frame-fatal). |
| Q10 | Any frame-fatal error | Stop writing data for this frame, do **not** assert `frame_done`, enter `RESYNC`, and ignore all input until the next Q1 frame boundary. Sticky status bit and its counter are updated; `frames_dropped` increments once per dropped frame (not once per error). |
| Q11 | `< 4` idle `vid_pclk` between `href` deassertion and the next assertion, or `vsync` asserted `< 16 vid_pclk` | Treat as `PROTOCOL_ERR` (frame-fatal). Simulation additionally fails assertion A6/A7. |
| Q12 | `CFG.MODE = 1` (single shot) and `DMA.SLICE_LIMIT` bytes have been written | Stop cleanly at the end of the current line, assert `dma_slice_done`, set `STATUS.SLICE_DONE`, and enter `IDLE`. This is **normal completion**, not an error, and must not set `RING_OVF`. |

### 4.1 Front-end state machine

```
        ┌───────────────────────────────────────────────┐
        ▼                                               │
     IDLE ──(ENABLE & ARM)──► WAIT_FRAME ──(Q1)──► CAPTURE
        ▲                          ▲                 │  │
        │                          │                 │  └─(frame end, no error)─► FRAME_DONE ─► WAIT_FRAME
        │                          └──(Q1)── RESYNC ◄─┘   (continuous: back to WAIT_FRAME;
        └──────(Q12 slice done, or ENABLE=0)──────────┘     single-shot or Q12: back to IDLE)
```

`STATUS.STATE` exposes the current state (`IDLE`, `WAIT_FRAME`, `CAPTURE`,
`RESYNC`, `FRAME_DONE`) so a host can distinguish "no sensor clock" from
"waiting for a frame" from "recovering from an error".

## 5. Status, error, and counter contract

| Field | Access | Meaning |
| --- | --- | --- |
| `STATUS.STATE` | RO | Front-end state (§4.1) |
| `STATUS.FRAME_ACTIVE` | RO | Inside an active frame |
| `STATUS.SLICE_DONE` | RW1C | Bounded slice completed normally (Profile A) |
| `STATUS.ODD_TAIL` | RW1C | A line produced a half-populated final word (informational) |
| `ERR.LINE_LEN_ERR` | RW1C | Short or long line (Q6/Q7) |
| `ERR.PIX_ALIGN_ERR` | RW1C | Odd byte count in a line (Q8) |
| `ERR.FRAME_LEN_ERR` | RW1C | Line count mismatch (Q9) |
| `ERR.PROTOCOL_ERR` | RW1C | `href` in blanking or blanking-interval violation (Q5/Q11) |
| `ERR.FIFO_OVF` | RW1C | CDC FIFO overflow — DMA missed its 5.33 µs drain deadline |
| `ERR.RING_OVF` | RW1C | SRAM ring overflow — consumer service assumption violated |
| `ERR.CNT_SAT` | RW1C | At least one counter below saturated (values are stale-high, not wrapped) |
| `CNT.frames_captured` | RO, saturating | Frames completed with no frame-fatal error |
| `CNT.frames_dropped` | RO, saturating | Frames abandoned for any reason |
| `CNT.fifo_ovf_count` | RO, saturating | CDC FIFO overflow events |
| `CNT.ring_ovf_count` | RO, saturating | Ring overflow events |
| `CNT.line_err_count` | RO, saturating | Line-level errors (Q6/Q7/Q8) |

Rules:

1. All error bits are **sticky** until written 1 to clear; an event is never lost
   because software was slow.
2. All counters **saturate** and set `CNT.CNT_SAT`; they never wrap silently.
   Counters are cleared only by an explicit `CNT_CLR` write or by reset.
3. Interrupts: `ERR.*` map to `vfe_err` (line/align/frame/protocol),
   `vfe_fifo_ovf`, and `dma_ring_ovf`; `STATUS.SLICE_DONE` maps to
   `dma_slice_done`; frame boundaries map to `vfe_frame_start` /
   `vfe_frame_done`. See ADR-0002 §7.
4. **No backpressure to the sensor exists.** Recovery is always
   drop-to-end-of-frame plus automatic resync at the next frame boundary.

## 6. Ring-buffer contract (consumer side)

| Field | Access | Meaning |
| --- | --- | --- |
| `DMA.RING_BASE` | RW | Byte base address of the ring in on-chip SRAM (word-aligned) |
| `DMA.RING_BYTES` | RW | Ring size in bytes, power of two, ≤ 16384 |
| `DMA.WPTR` | RO | Hardware write pointer (byte offset) |
| `DMA.RPTR` | RW | Consumer read pointer (byte offset) — advanced by the SPI egress engine or the host |
| `DMA.WATERMARK` | RW | Fill level at which `dma_ring_half` is raised |
| `DMA.SLICE_LIMIT` | RW | Bytes to capture in single-shot mode (≤ `RING_BYTES`) |

- Fill level = `(WPTR - RPTR) mod RING_BYTES`. Full is detected one word before
  ambiguity (classic full/empty distinction), so `WPTR == RPTR` always means
  empty.
- **Drop-newest** on full: hardware never advances over unread data. The
  in-buffer content therefore remains a contiguous, valid byte run at all times;
  the *discontinuity* caused by a drop is always at a frame boundary because the
  remainder of the frame is discarded (Q10).
- No whole frame is ever resident: at 16 KiB the ring holds ≈ 12.8 active lines
  of a 640-wide RGB565 frame (2.7 % of a frame).

## 7. Testbench obligations

### 7.1 Video-source BFM

The BFM drives exactly the pins of §1 and must support:

| Capability | Purpose |
| --- | --- |
| Configurable `vid_pclk` frequency, duty cycle, and jitter injection | Timing-robustness and CDC exercise |
| Configurable polarities and sampling edge, matched or **deliberately mismatched** against `CFG.*` | Verifies polarity configuration and misconfiguration detection |
| Configurable geometry and blanking intervals, including minimum-legal blanking | Boundary coverage |
| Pixel source from a file (raw RGB565 or a simple image format), plus generated patterns (counter, colour bars, single-pixel walk) | Golden-model comparison and quick debug |
| **Error injection:** short line, long line, odd byte count, missing line, extra line, `href` in blanking, `vsync` too short, sub-minimum blanking, clock stop mid-frame | Directly exercises Q5–Q11 |
| Rate perturbation of the consumer/sink model (stall, slow drain, burst drain) | Exercises FIFO and ring overflow paths and the 5.33 µs deadline |

### 7.2 Golden reference model

Given the BFM's source image, geometry, and decimation settings, the reference
model computes the exact expected byte sequence written to the ring:

1. Apply frame-skip, then vertical line-skip, then horizontal pixel-skip.
2. Assemble RGB565 pixels big-endian from the byte stream.
3. Pack two pixels per 32-bit word, earlier pixel in `[15:0]`.
4. Truncate at the end of the last complete frame before any injected fatal
   error, or at `SLICE_LIMIT` in single-shot mode.

The checker compares the ring content, the final `WPTR`, all sticky error bits,
and all counters against the model. A test that matches data but mismatches
counters or status bits **fails**.

### 7.3 Assertions (minimum set)

| ID | Assertion |
| --- | --- |
| A1 | `vid_data` and `vid_href` are stable in a window around the configured `vid_pclk` sampling edge |
| A2 | `vid_href` is never asserted while the frame is in vertical blanking |
| A3 | Exactly `CFG.HEIGHT` `href` assertions occur between consecutive `vsync` leading edges in an error-free frame |
| A4 | Each `href` assertion lasts exactly `2 × CFG.WIDTH` `vid_pclk` in an error-free frame |
| A5 | `vsync` assertion width ≥ 16 `vid_pclk` |
| A6 | ≥ 4 idle `vid_pclk` between consecutive `href` assertions |
| A7 | `vid_pclk` period ≥ 40 ns (≤ 25 MHz) |
| A8 | VFE configuration fields do not change while `CTRL.ENABLE = 1` (CDC-2 quasi-static rule) |
| A9 | The CDC FIFO never overflows unless `ERR.FIFO_OVF` is set in the same frame, and never underflows |
| A10 | `WPTR` never advances past `RPTR` (drop-newest invariant) |
| A11 | `frame_done` is never asserted for a frame in which any frame-fatal error was detected |
| A12 | After any frame-fatal error, no further data words are written until the next frame boundary |
| A13 | `SLICE_DONE` and `RING_OVF` are never set by the same event |
| A14 | No combinational path exists between the two stages of any synchronizer (structural/CDC-tool check, not simulation) |

## 8. Open points for the microarchitecture story

1. Exact register offsets and bit positions (owned by the top-level architecture
   document and the machine-readable register description).
2. Whether the end-of-line/end-of-frame markers travel as FIFO sideband bits or
   as a separate small event FIFO — both satisfy this contract.
3. Whether the SPI egress engine consumes the ring directly as a second DMA
   channel or is fed by the same DMA engine in a second mode.
