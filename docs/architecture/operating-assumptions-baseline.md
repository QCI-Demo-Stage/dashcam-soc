# Dashcam SOC — Reference SoC Operating Assumptions Baseline

| Field | Value |
| --- | --- |
| Document ID | ARCH-OAB-001 |
| Version | 0.1 |
| Status | **Proposed — awaiting Architecture Freeze gate approval** (not yet approved) |
| Story | Select Feasible Reference SoC Operating Assumptions (`5075aab8-b64a-46ff-bce3-e5d9e93a7974`) |
| Epic | Project Governance, Requirements, and Architecture Freeze |
| Supersedes | — |
| Controlled input to | Top-level SoC architecture, feasibility analysis, microarchitecture and RTL planning |
| Change control | Any deviation requires a change request per the governance package (CR workflow), including impact analysis on area, timing, schedule, and verification scope |

## 1. Purpose

This document is the **decision package** that fixes the constrained operating
assumptions under which the Dashcam SOC reference ASIC is implementable in an
open-PDK / open-source flow **without external memory and without hardened
camera PHYs**.

It is the single controlled source for:

- the video input interface, pixel qualification semantics, pixel format, frame
  dimensions and frame rate;
- the on-chip buffering / limited-streaming strategy and its overflow behaviour;
- the control-plane approach, bus protocol, peripheral baseline, watchdog role;
- target clocks and asynchronous boundary candidates;
- preliminary PPA acceptance thresholds.

Detailed rationale, candidate comparison, and rejected alternatives are recorded
in the ADRs and the decision log:

- [ADR-0001 — Video input interface and buffer strategy](adr/ADR-0001-video-input-interface-and-buffer-strategy.md)
- [ADR-0002 — Control, bus, peripheral, and clock baseline](adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md)
- [Architecture decision log](decision-log.md)
- [Video input timing and pixel-qualification contract](interface-contracts/video-input-timing-contract.md)
- [Preliminary PPA acceptance thresholds](ppa-acceptance-thresholds.md)
- [Requirement register additions and traceability](../requirements/requirement-register-and-traceability.md)
- [Feasibility record (FEAS-REC-001)](../feasibility/feasibility-record.md) — the
  quantitative verification of these assumptions, including three change requests
  against figures published below

## 2. Status, evidence class, and open items (transparency statement)

The following statements about this document's confidence level are deliberate
and must not be removed when the document is reviewed:

1. **Approval status.** This baseline is *proposed*. No approval by the
   Architecture Freeze gate, Change Control Board, or any named reviewer has
   been obtained or is implied by this document.
2. **Numeric evidence class.** All area, power, and gate-count figures are
   **preliminary planning limits derived from analytical estimates**, not
   measured synthesis, place-and-route, or silicon data. They are labelled
   `[EST]` where they appear. They must be confirmed or revised by the
   feasibility-analysis story before Architecture Freeze.
3. **Bandwidth and timing arithmetic** is derived from the pixel-clock and frame
   geometry stated here and is reproducible from the formulas shown in
   [ADR-0001 §6](adr/ADR-0001-video-input-interface-and-buffer-strategy.md#6-quantified-service-and-buffer-analysis).
   These figures are labelled `[CALC]`.
4. **Upstream dependency.** The prior story delivered the controlled scope, SRS,
   and governance package as a separate documentation artifact that is **not
   present in this repository**. The requirement IDs introduced here
   (`REQ-*`) are therefore **provisional allocations** that must be merged into,
   and re-numbered against, the SRS baseline when it is imported. This is
   tracked as open item **OI-3** below.
5. **Escalation.** Items requiring human judgement are listed as open items and
   are explicitly escalated to the architecture owner rather than silently
   resolved.

| Open item | Description | Owner | Needed by |
| --- | --- | --- | --- |
| OI-1 | Confirm selected SRAM macro family and per-macro area/timing against the chosen open PDK; validate the 32 KiB on-chip budget and the ≤ 1.5 mm² core-area limit | Physical design lead | Feasibility analysis |
| OI-2 | Confirm 50 MHz `clk_core` closure margin in the selected open flow with the chosen SRAM macros | Physical design lead | Feasibility analysis |
| OI-3 | Merge provisional `REQ-*` IDs into the SRS baseline and update the traceability matrix | Requirements owner | Architecture Freeze |
| OI-4 | Confirm availability of a DVP-style (parallel) sensor for the hardware demonstration profile, or accept simulation/FPGA-only demonstration | System lead | Architecture Freeze |
| OI-5 | Confirm the external clock sources (24 MHz pixel clock source, core clock source, 32.768 kHz always-on clock) are available on the demonstration board | System lead | Architecture Freeze |
| OI-6 | Confirm that a CPU-less FSM control plane is acceptable, i.e. that the project's "firmware" deliverables may be host-driven register sequences over the UART bridge rather than on-chip software (see [ADR-0002 §4.2](adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md#42-selected-control-plane)) | Architecture owner | Architecture Freeze |

Open items **OI-7 … OI-10** were added by the feasibility record and are listed in
[FEAS-REC-001 §6.1](../feasibility/feasibility-record.md#61-new-open-items):
zero slack in the SRAM budget, reconciling the bus-occupancy limit with SRAM wait
states, the sensor data-valid window, and the absence of any DFT budget. They must
be merged into the table above at Architecture Freeze.

**Figures below that the feasibility record has revised.** Change requests
CR-F-001 … CR-F-003 ([FEAS-REC-001 §6.2](../feasibility/feasibility-record.md#62-proposed-change-requests-against-the-baseline))
propose corrections to the ingress rate in §3.1, the CDC-FIFO drain deadline in
ADR-0001 §6, and the "25 MHz minimum functional" clock claim in §3.2. None is
approved. Until they are decided, treat those three figures as **known to be
optimistic** and use the corrected values from the feasibility record for any
service or margin analysis.

## 3. Baseline at a glance

### 3.1 Video input and buffering

| Assumption | Selected value | Requirement |
| --- | --- | --- |
| Sensor-facing interface | 8-bit **parallel DVP-style** digital video port: `vid_pclk`, `vid_vsync`, `vid_href`, `vid_data[7:0]`; all-digital, source-synchronous, no PHY, no SerDes, no PLL | REQ-VID-001 |
| Verification abstraction | Identical signal/timing contract driven by a testbench video-source BFM from a file; no separate RTL mode | REQ-VID-002 |
| Pixel qualification | Pixel byte accepted on the configured active edge of `vid_pclk` while `vid_href` is asserted, inside a frame delimited by `vid_vsync`; polarities and active edge configurable (3 bits) | REQ-VID-003 |
| Pixel format | **RGB565**, 2 bytes per pixel, high byte first (`{R[4:0],G[5:3]}` then `{G[2:0],B[4:0]}`) | REQ-VID-004 |
| Frame dimensions | **640 × 480** active (VGA) baseline; RTL parameterized `VID_WIDTH`/`VID_HEIGHT`; regressions may use reduced geometry (e.g. 64 × 48) | REQ-VID-005 |
| Frame rate | **30 fps nominal**; `vid_pclk` = 24 MHz nominal, **25 MHz maximum** timed value | REQ-VID-006 |
| Ingress rate | 18.432 MB/s average, 24 MB/s peak during active lines `[CALC]` | REQ-VID-006 |
| Buffering model | **Limited streaming.** Two-stage: (1) 32 × 32-bit asynchronous CDC FIFO in the video front end; (2) ≤ 16 KiB ring buffer in on-chip SRAM. **No whole frame is ever stored on chip.** | REQ-BUF-002 |
| On-chip SRAM budget | ≤ 32 KiB total baseline (16 KiB video ring + 8 KiB descriptor/scratch + 8 KiB reserve) `[EST]` | REQ-BUF-002 |
| Rate-matching controls | Horizontal pixel-skip ÷{1,2,4,8}, vertical line-skip ÷{1,2,4,8}, frame-skip ÷{1,2,4,8}; decimation by *skipping only* (no filtering, no ISP) | REQ-BUF-004 |
| Overflow behaviour | No backpressure to the sensor. On FIFO or ring overflow: drop the remainder of the current frame, set sticky status, increment a saturating drop counter, raise an interrupt, and resynchronize at the next `vid_vsync` frame start (frame-granular, never a torn frame) | REQ-BUF-003, REQ-VID-008 |
| Ring overflow policy | **Drop-newest** — never overwrite data the consumer has not yet read | REQ-BUF-003 |
| Excluded | Hardened MIPI CSI-2 D-PHY, any MIPI PHY or LVDS SerDes, external DDR/LPDDR, production ISP (demosaic, AWB, AE, gamma, denoise), video compression | REQ-SCP-001, REQ-SCP-002, REQ-SCP-003 |

### 3.2 Control, bus, peripherals, clocks

| Assumption | Selected value | Requirement |
| --- | --- | --- |
| Control plane | **Hardwired Control & Sequencing Unit (CSU)** — FSM-based register/sequence controller. **No CPU core in the baseline.** | REQ-CTL-001 |
| Host/firmware path | UART-to-bus bridge exposing the full register map to an off-chip host; "firmware" is a host-side register-sequence script | REQ-CTL-002 |
| Bus protocol | **Wishbone B4, Classic Standard single cycles**, 32-bit data, byte-select `SEL[3:0]`, no bursts, no registered-feedback/pipelined mode in the baseline | REQ-BUS-001 |
| Bus masters | 2: CSU/host bridge (M0), video DMA (M1). Fixed priority M1 > M0; worst-case M0 blocking is bounded at 1.28 µs at 50 MHz `[CALC]` | REQ-BUS-002 |
| Bus slaves | SRAM, VFE, DMA, INTC, RST/CLK manager, timer, WDT shadow, CSU ID/control, UART, I2C, SPI, GPIO | REQ-BUS-002 |
| Bus error handling | 4 KiB decode granularity; unmapped access and access timeout (`> 64` cycles without `ACK`) return `ERR` and raise `sys_bus_timeout` | REQ-BUS-003, REQ-BUS-004 |
| Peripheral baseline | UART (debug + host bridge), I2C master (sensor config), SPI master (egress sink), GPIO ×8, 32-bit timer, watchdog timer | REQ-PER-001 … REQ-PER-006 |
| Deferred peripherals | CAN, SDIO/eMMC, PWM, RTC, audio, second I2C/SPI instance, JTAG debug, USB, Ethernet — change control required | REQ-SCP-004 |
| Watchdog role | Always-on domain, two-stage: warning interrupt at T1, system reset request at T2; write-once enable lock; reset cause retained through core reset | REQ-PER-006 |
| Clock domains | `clk_core` 50 MHz target (25 MHz minimum functional), `clk_pix` ≤ 25 MHz (sensor-sourced), `clk_aon` 32.768 kHz | REQ-CLK-001 |
| Clock generation | **All clocks supplied externally.** No on-chip PLL, DLL, or oscillator | REQ-CLK-002 |
| Async boundaries | CDC-1 `clk_pix`→`clk_core` (async FIFO), CDC-2 `clk_core`→`clk_pix` (handshake + 2FF), CDC-3 `clk_aon`↔`clk_core` (handshake + 2FF), CDC-4 asynchronous pad inputs → `clk_core` (2FF synchronizer + optional debounce) | REQ-CLK-003 |
| Reset | 2 reset domains (`rst_aon_n`, `rst_core_n`); asynchronous assert, synchronized deassert; documented reset-domain crossing at the AON/core boundary | REQ-RST-001 |

### 3.3 Flow and PDK compatibility constraints

| Constraint | Value | Requirement |
| --- | --- | --- |
| PDK class | Open PDK with open standard-cell library and open/generated SRAM macros | REQ-FLW-001 |
| Implementation flow | Open-source synthesis + place-and-route + DRC/LVS/antenna/density + STA | REQ-FLW-001 |
| RTL language subset | Synthesizable SystemVerilog restricted to the subset accepted by the selected open synthesis tool (elaboration-time parameters, no classes/interfaces in synthesizable RTL, no `always_ff` constructs unsupported by the tool version); SV→V conversion permitted in the flow | REQ-FLW-002 |
| Analog/mixed-signal content | None. No PLL, no PHY, no ADC, no bandgap, no analog IP | REQ-FLW-003 |
| Voltage domains | Single core supply, single IO supply; no multi-Vdd, no power gating, no retention | REQ-FLW-004 |
| Macro content | On-chip SRAM macros from the open PDK/compiler only; no third-party or vendor-encrypted IP | REQ-FLW-005 |

## 4. Preliminary PPA acceptance thresholds (summary)

Full definitions, measurement methods, and confidence labels are in
[ppa-acceptance-thresholds.md](ppa-acceptance-thresholds.md).

| ID | Threshold | Class |
| --- | --- | --- |
| REQ-PPA-001 | `clk_core` closes at 50 MHz with ≥ 5 % (1.0 ns) positive setup slack at the slow signoff corner; zero unwaived setup/hold violations at all signoff corners | Target |
| REQ-PPA-002 | Standard-cell logic area ≤ 0.35 mm²; total core (logic + macros) ≤ 1.5 mm² | `[EST]` |
| REQ-PPA-003 | On-chip SRAM ≤ 32 KiB | Fixed |
| REQ-PPA-004 | Post-route estimated total power ≤ 60 mW at nominal corner, `clk_core` = 50 MHz | `[EST]` |
| REQ-PPA-005 | Sustains capture Profile A (640×480 RGB565 @ 30 fps ingress) with zero dropped frames over a 100-frame regression, and egress Profile B with zero drops | `[CALC]` |
| REQ-PPA-006 | DRC, LVS, antenna, and density checks clean, with documented waivers only | Fixed |
| REQ-PPA-007 | Placement utilization ≤ 50 % at first floorplan iteration to protect routability in the open flow | `[EST]` |

## 5. Reference conventions

Where design conventions are needed and no project-specific convention exists,
the baseline adopts the conventions of the **OpenTitan** project
(<https://github.com/lowRISC/opentitan>) — a mature, silicon-proven open-source
design — rather than inventing new ones. Specifically:

- **Comportability-style register conventions:** per-block `INTR_STATE` (W1C),
  `INTR_ENABLE`, `INTR_TEST` registers; explicit RO/RW/W1C access classes;
  machine-readable register description as the single source of truth for RTL,
  documentation, and host-side headers (REQ-CTL-004).
- **Block documentation structure:** theory of operation, interfaces, register
  table, and programmer's guide sections per block.
- **CDC discipline:** all crossings enumerated in a table with the crossing
  mechanism named, and multi-bit crossings restricted to FIFO or handshake
  schemes (REQ-CLK-003).
- **Always-on watchdog behaviour** modelled on OpenTitan's always-on timer
  concept (bark/bite two-stage response), simplified to this project's scope
  (REQ-PER-006).

The baseline intentionally **diverges** from OpenTitan in two places, and the
reasons are recorded in [ADR-0002](adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md):

1. Bus protocol: Wishbone B4 instead of TileLink Uncached Lightweight.
2. Control plane: FSM sequencer instead of an Ibex RISC-V core.

## 6. Consumers of this baseline

| Downstream activity | What it must take from here |
| --- | --- |
| Top-level SoC architecture | Block list, bus topology, master/slave roles, address-map allocation policy, interrupt allocation, clock/reset domains |
| Feasibility analysis | SRAM budget, bandwidth arithmetic, clock targets, preliminary PPA thresholds, open items OI-1/OI-2 — **delivered as [FEAS-REC-001](../feasibility/feasibility-record.md)** |
| Physical-flow epic | Clock targets and uncertainty budget, PPA thresholds, and the observation points, risk register and **unsatisfied prerequisite register** in [FEAS-PPA-001](../feasibility/ppa-validation-assumptions-and-handoff.md) |
| Microarchitecture and verification planning | Video timing contract, error/status semantics, CDC list, register conventions |
| RTL planning | Parameter list, block partitioning, protocol rules, decimation and overflow behaviour |

Any downstream document that contradicts this baseline is defective; correct the
downstream document or raise a change request against this one.
