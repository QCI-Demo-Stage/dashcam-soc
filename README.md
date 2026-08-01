# Dashcam SOC

A reference digital ASIC project: a modular, tapeout-oriented system-on-chip for
an embedded dashcam reference platform, implemented through an open-source ASIC
flow on an open PDK. The primary deliverable is a final GDSII database produced
by a disciplined, auditable end-to-end digital IC lifecycle — not an RTL
prototype.

## Status

**Phase 1 — Requirements and Architecture Baseline.** No RTL exists yet; RTL
development begins only after architecture decisions are frozen.

The current work product is the **reference SoC operating-assumptions decision
package**, which selects the constrained assumptions that make the design
implementable without external memory or hardened camera PHYs:

- 8-bit parallel DVP-style video input — no MIPI PHY, no SerDes, no analog content
- RGB565, 640 × 480, 30 fps nominal (`vid_pclk` ≤ 25 MHz)
- Limited streaming: 128 B asynchronous CDC FIFO + ≤ 16 KiB on-chip SRAM ring;
  **no whole frame is ever stored**, on chip or off chip
- Frame-granular drop on overflow, sticky status, saturating counters, automatic
  resynchronization; no backpressure to the sensor
- Hardwired FSM control plane (no CPU) with a UART-to-bus host bridge
- Wishbone B4 Classic 32-bit interconnect, two masters, 4 KiB decode granularity
- Minimum peripheral set: UART, I2C master, SPI master, GPIO ×8, timer,
  always-on watchdog, reset/clock manager, interrupt controller
- Three asynchronous clock domains: `clk_core` 50 MHz target, `clk_pix` ≤ 25 MHz,
  `clk_aon` 32.768 kHz — all externally supplied, no PLL
- Preliminary PPA acceptance thresholds with explicit evidence classes

All of it is **Proposed**, pending the Architecture Freeze gate review.

### Feasibility analysis

The operating assumptions have now been converted into a **quantitative
feasibility record** proving the reference mode can run without external memory:

| Result | Value |
| --- | --- |
| Peak input data rate (worst case) | 25.00 MB/s |
| Sustained DMA service requirement | 20.41 MB/s |
| DMA egress capability / headroom | 100.00 MB/s / 4.00× |
| Maximum acceptable DMA service latency | 4.32 µs (216 `clk_core` cycles) |
| Worst-case CDC-FIFO occupancy | 37.1 % of usable depth |
| Aggregate bus utilization | 31.0 % of a 40 % budget |
| Active frame memory vs SRAM budget | 600 KiB vs 32 KiB — **18.75× over**, hence limited streaming |
| Largest safe ring buffer | 16 KiB (12.8 lines, 2.7 % of a frame) |
| `clk_core` acceptance floor | 41 MHz — the 50 MHz target has 22 % margin |
| Machine-evaluated feasibility criteria | **20 of 20 pass** |

The `[CALC]` figures come from an [executable workbook](tools/feasibility/), so
they can be regenerated and diffed rather than trusted:

```sh
node --experimental-strip-types tools/feasibility/report.ts
```

**Nothing above is a measurement.** No RTL exists yet, and **no physical-implementation
flow has been run** — no OpenLane, OpenROAD, or equivalent execution has been
performed, configured, scheduled, or triggered. Its prerequisites (repository
reference, branch, PDK configuration, tool access) are all unsatisfied, and area
and power figures remain unverified engineering estimates dominated by an
unselected SRAM macro.

Start at [`docs/README.md`](docs/README.md), or go directly to the
[feasibility record](docs/feasibility/feasibility-record.md).

## Explicit exclusions

External DDR/LPDDR, hardened MIPI CSI-2 or any camera PHY, production image
signal processing, video compression, a security subsystem, CAN, SDIO, USB,
Ethernet, on-chip PLLs, power gating, and multi-voltage domains are excluded.
Adding any of them requires an approved change request with impact analysis.

This project does **not** claim automotive qualification, ISO 26262 compliance,
foundry production readiness, or silicon-proven operation.

## Reference

Conventions for block structure, register and interrupt definitions, CDC
discipline, and documentation style follow the
[OpenTitan](https://github.com/lowRISC/opentitan) project — a mature,
silicon-proven open-source design — rather than being invented here. Deliberate
divergences (bus protocol and control plane) are documented in
[ADR-0002](docs/architecture/adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md).
