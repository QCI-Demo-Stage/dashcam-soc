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

Start at [`docs/README.md`](docs/README.md).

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
