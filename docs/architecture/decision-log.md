# Architecture Decision Log

| Field | Value |
| --- | --- |
| Document ID | ARCH-LOG-001 |
| Version | 0.1 |
| Status | Living document. Entries below are **Proposed** pending the Architecture Freeze gate. |
| Scope of this revision | Decisions produced by the story *Select Feasible Reference SoC Operating Assumptions* (`5075aab8-b64a-46ff-bce3-e5d9e93a7974`) |
| Log date for all entries in this revision | 2026-08-01 |

Rules for this log:

- One row per decision. Decisions are never edited in place once approved — they
  are **superseded** by a new entry that references the old one.
- Every decision names the alternatives that were rejected and why, so a later
  reader can tell the difference between "not considered" and "considered and
  rejected".
- Every decision names a **revisit trigger**: the observable condition that would
  justify re-opening it. A decision without a revisit trigger is a guess.
- Approval is a human action. No entry in this log may be marked `Approved` by an
  automated process.

## 1. Decision register

| ID | Area | Decision | Rejected alternatives | Primary reason | ADR | Requirements | Revisit trigger | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| D-001 | Video input | 8-bit parallel DVP-style input (`pclk`/`vsync`/`href`/`data[7:0]`) | 16-bit parallel; BT.656 embedded sync; MIPI CSI-2 + hard D-PHY; CSI-2 + soft LVDS; sub-LVDS/HiSPi; transaction-level-only input | Only all-digital, single-ended, SDR option that the open PDK and open flow can implement, time, and verify | ADR-0001 §2.1 | REQ-VID-001 | A hardened open-PDK camera PHY becomes available, or the demonstration board only offers a serial sensor | Proposed |
| D-002 | Verification abstraction | The same pin-level contract is driven by a testbench BFM; no separate "simulation mode" RTL path | Separate abstract/transaction input mode in RTL; dual-path design | A second RTL path would be untested in silicon and would double the qualification logic | ADR-0001 §2.1 | REQ-VID-002 | Never (a second RTL input path is a defect, not an upgrade) | Proposed |
| D-003 | Pixel format | RGB565, 2 B/pixel, high byte first | Y8/raw8; YUV422; RGB888; raw Bayer 10/12-bit | Display-ready without any ISP function; matches the common DVP default; fixed 2 B/pixel keeps packing trivial | ADR-0001 §2.2 | REQ-VID-004 | Bandwidth pressure (would favour Y8) or a sensor that cannot emit RGB565 | Proposed |
| D-004 | Frame geometry | 640 × 480 active, parameterized; regressions may use reduced geometry | 1280 × 720; 320 × 240 fixed; runtime-only geometry with no parameter | VGA is the smallest geometry that is still a recognisable capture demonstration; parameterization keeps regressions fast | ADR-0001 §4.2 | REQ-VID-005 | Area/bandwidth pressure, or a requirement for HD capture (needs external memory ⇒ change control) | Proposed |
| D-005 | Frame rate / pixel clock | 30 fps nominal, `vid_pclk` 24 MHz nominal / 25 MHz timed maximum | 60 fps; 15 fps; 48 MHz pclk | 30 fps at 24 MHz is the standard parallel-VGA operating point and leaves ≈ 5× core-side bus headroom | ADR-0001 §6 | REQ-VID-006 | `clk_core` target reduced below 25 MHz, or sensor supplies a faster clock | Proposed |
| D-006 | Buffering | Two-stage limited streaming: 128 B async CDC FIFO + ≤ 16 KiB SRAM ring | Full on-chip frame buffer (600 KiB); double frame buffer (1200 KiB); DDR frame buffer; N-line buffer in the video block; zero-elasticity streaming | Only option inside the ≤ 32 KiB SRAM budget that still provides ≥ 683 µs of consumer elasticity | ADR-0001 §2.3, §6 | REQ-BUF-002, REQ-BUF-005 | SRAM budget changes materially, or a fast egress path is added | Proposed |
| D-007 | Rate matching | Skip-only decimation: H ÷{1,2,4,8}, V ÷{1,2,4,8}, frame ÷{1,2,4,8} | Averaging/binning decimation; ROI-only cropping; compression | Averaging and compression are ISP/codec scope (excluded); skipping is a few counters | ADR-0001 §2.3 | REQ-BUF-004, REQ-SCP-003 | Image-quality requirement is added through change control | Proposed |
| D-008 | Overflow policy | No sensor backpressure; drop remainder of frame, sticky status, saturating counters, interrupt, automatic resync at the next frame boundary; ring policy is **drop-newest** | Overwrite-oldest ring; stall the sensor (impossible); pixel- or line-granular drop; halt capture until software intervenes | Frame granularity guarantees the consumer never sees a torn frame; drop-newest keeps already-buffered data coherent; automatic resync avoids a software dependency for liveness | ADR-0001 §5 | REQ-BUF-003, REQ-VID-007, REQ-VID-008, REQ-VID-010 | A consumer appears that prefers the newest data over the oldest (would favour overwrite-oldest as a configurable mode) | Proposed |
| D-009 | Operating profiles | Profile A bounded full-rate slice (silicon), Profile B continuous decimated to SPI (silicon), Profile C continuous full-rate (simulation only) | Claiming continuous full-rate capture in silicon | There is no ≥ 18.4 MB/s egress path without external memory; the limitation is stated rather than implied | ADR-0001 §4.4 | REQ-BUF-006, REQ-PPA-005 | A high-throughput egress path is approved | Proposed |
| D-010 | Scope exclusion | Hardened MIPI CSI-2 / any MIPI or LVDS PHY excluded; no placeholder RTL, pins, registers, or documentation stubs | Reserving pins/registers "for later" | Placeholders create the appearance of support and cost review effort; exclusion must be unambiguous | ADR-0001 §3 | REQ-SCP-001 | Change request with PDK/IP sourcing and analog-scope impact analysis | Proposed |
| D-011 | Scope exclusion | External DDR/LPDDR and any external memory excluded | On-chip controller with an off-chip PHY; QSPI PSRAM as a compromise buffer | DDR PHY is analog content unavailable in the open PDK; QSPI PSRAM bandwidth (≈ 10–20 MB/s at best, with protocol overhead) would not remove the need for the limited-streaming design and adds a new interface to verify | ADR-0001 §3 | REQ-SCP-002, REQ-BUF-001 | Change request with pad, board, and verification impact analysis | Proposed |
| D-012 | Scope exclusion | Production ISP functions excluded (demosaic, AWB, AE, gamma, lens shading, denoise, sharpening, compression) | Minimal "just gamma" or "just AE statistics" | Any ISP function opens an image-quality requirement axis with no acceptance criteria in this project | ADR-0001 §3 | REQ-SCP-003 | Change request defining measurable image-quality acceptance criteria | Proposed |
| D-013 | Bus protocol | Wishbone B4, Classic Standard single cycles, 32-bit, no bursts | AXI4-Lite; AXI4; APB as the system bus; TileLink-UL (OpenTitan's choice); bespoke minimal bus | Lowest protocol complexity that is still a **published, documented** protocol with open-flow ecosystem familiarity; ≈ 20 % occupancy means richer protocols buy nothing | ADR-0002 §2 | REQ-BUS-001 | A master needing outstanding transactions or bursts is added; or reuse of a TL-UL-based block becomes central | Proposed |
| D-014 | Bus topology & arbitration | Single shared bus, 2 masters, fixed priority DMA > host with bounded 1.28 µs blocking | Round-robin arbitration; crossbar; separate video-only bus to SRAM | Protects the 5.33 µs FIFO drain deadline; blocking of the configuration master is bounded and harmless | ADR-0002 §3.1 | REQ-BUS-002, REQ-BUS-005 | A second latency-sensitive master appears, or measured M0 starvation | Proposed |
| D-015 | Bus error behaviour | `ERR` on unmapped address, illegal access width to a register slave, and > 64-cycle timeout; `sys_bus_timeout` interrupt | Silent aliasing; read-as-zero for unmapped space; no timeout | Silent aliasing hides integration bugs; a timeout prevents a single unresponsive slave from hanging the SoC | ADR-0002 §2.3 | REQ-BUS-003, REQ-BUS-006 | None expected | Proposed |
| D-016 | Address allocation | 4 KiB per block, region by `ADR[31:28]`, block by `ADR[15:12]`, sparse decode, no aliasing | 256 B per block (tight); 64 KiB per block (wasteful decode); packed contiguous map | 4 KiB gives room for register growth and keeps the decoder a small comparison on two nibbles | ADR-0002 §3.2 | REQ-BUS-004 | A block needing > 4 KiB of registers or a memory-mapped buffer window | Proposed |
| D-017 | Control plane | Hardwired Control & Sequencing Unit (FSM) + UART-to-bus bridge; **no CPU** | Ibex RV32; PicoRV32; SERV; external-host-only with no on-chip sequencer | Removes toolchain, boot ROM, and instruction-memory demands that do not fit the ≤ 32 KiB SRAM budget; keeps the whole control plane register-observable. **Escalated as OI-6** because it reinterprets the project's "firmware" deliverable as host-side register sequences | ADR-0002 §4 | REQ-CTL-001, REQ-CTL-002 | Architecture owner requires on-chip programmability, or control policy complexity grows beyond a table-driven FSM | Proposed |
| D-018 | Peripheral baseline | UART, I2C master, SPI master, GPIO ×8, 32-bit timer, AON watchdog, reset/clock manager, INTC — and nothing else | CAN; SDIO/eMMC; PWM; RTC; second I2C/SPI; JTAG debug; USB; Ethernet; audio; display controller | Inclusion test is "a declared demonstration scenario cannot run without it"; every rejected block fails that test | ADR-0002 §5 | REQ-PER-001…007, REQ-SCP-004 | Change request with area/timing/pad/verification impact analysis | Proposed |
| D-019 | Watchdog | Always-on domain, two-stage warn → reset, magic-value pet, write-once enable lock, reset cause retained across a bite | Single-stage reset-only watchdog; windowed watchdog; watchdog in the core clock domain | A warning stage makes failures diagnosable; the AON domain means a core-clock or core-reset failure cannot disable the supervisor; windowing adds configuration complexity with no scenario requiring it | ADR-0002 §5.6 | REQ-PER-006, REQ-RST-003 | A requirement for detecting *early* pets (would favour windowed) | Proposed |
| D-020 | Clock targets | `clk_core` 50 MHz target / 25 MHz minimum; `clk_pix` ≤ 25 MHz sensor-sourced; `clk_aon` 32.768 kHz | 100 MHz core stretch target; 25 MHz core; synchronous pix/core relationship | 50 MHz is the lowest frequency that comfortably meets the 19.6 MB/s DMA service requirement; higher targets add open-flow closure risk for throughput nothing consumes | ADR-0002 §6.1, §6.4 | REQ-CLK-001 | Feasibility analysis shows 50 MHz cannot close (OI-2), or a new bandwidth consumer appears | Proposed |
| D-021 | Clock generation | All clocks external; no on-chip PLL, DLL, or oscillator | On-chip PLL for the core clock; ring oscillator for the AON clock | Any of these is analog/mixed-signal content, excluded by the flow constraints | ADR-0002 §6.1 | REQ-CLK-002, REQ-FLW-003 | An open-PDK-qualified digital PLL/oscillator macro becomes available and a scenario needs it | Proposed |
| D-022 | CDC strategy | Four enumerated crossing groups (CDC-1 async FIFO, CDC-2 quasi-static + handshake, CDC-3 AON handshake, CDC-4 pad synchronizers) plus one reset-domain crossing (RDC-1); unlisted crossings are defects | Ad-hoc per-block synchronizers; "synchronize everything with 2 flops" | Multi-bit crossings through 2-flop synchronizers are a classic silicon failure mode; an enumerated table is auditable by CDC tooling | ADR-0002 §6.2 | REQ-CLK-003 | New clock domain added | Proposed |
| D-023 | Reset strategy | Two reset domains (`rst_aon_n`, `rst_core_n`), asynchronous assert with synchronized deassert per clock domain, retained reset cause | Single global reset; fully synchronous reset; per-block independent resets | Two domains are the minimum that lets the watchdog survive a core reset; synchronized deassertion prevents reset-removal races | ADR-0002 §6.3 | REQ-RST-001, REQ-RST-002 | Addition of a power domain or retention requirement | Proposed |
| D-024 | Low power | No fine-grain clock gating, no power gating, no retention, no multi-Vdd in the baseline; coarse per-block clock enables only | Automatic clock-gate insertion during synthesis; power domains | Keeps the physical flow single-corner-simple and avoids gating-related timing and verification risk; coarse enables still allow power comparison | ADR-0002 §6.1 | REQ-CLK-004, REQ-FLW-004 | Power threshold REQ-PPA-004 is missed | Proposed |
| D-025 | Interrupts | 16 level-sensitive sources aggregated by an INTC; fixed IDs, never renumbered; error sources unmasked at reset, event sources masked | Vectored/nested priority controller; edge-sensitive sources; per-source output pins | Level-sensitive with sticky W1C status is the least error-prone pattern for a polling host and an FSM; 16 sources cover every declared block | ADR-0002 §7 | REQ-INT-001…003 | More than 16 sources needed | Proposed |
| D-026 | Register conventions | OpenTitan comportability-style `INTR_STATE`/`INTR_ENABLE`/`INTR_TEST`, explicit access classes, one machine-readable register source of truth, sticky status, saturating counters | Hand-written register files and separately maintained documentation | Divergence between RTL, documentation, and host scripts is the most common integration defect in register-driven SoCs | ADR-0002 §4.4 | REQ-CTL-004 | None expected | Proposed |
| D-027 | Reference conventions | Adopt OpenTitan (<https://github.com/lowRISC/opentitan>) as the convention reference for block structure, documentation, CDC discipline, and AON watchdog behaviour, while diverging on bus protocol (D-013) and control plane (D-017) — divergences documented | Designing conventions from scratch; adopting OpenTitan wholesale including TL-UL and Ibex | Borrowing conventions from a silicon-proven open design is cheaper and more reviewable than inventing them; wholesale adoption would import a tooling stack disproportionate to this scope | ADR-0002 §2.2 | REQ-CTL-004 | — | Proposed |
| D-028 | PPA thresholds | Preliminary thresholds REQ-PPA-001…007, each labelled with its evidence class (`[EST]`/`[CALC]`/Fixed) | Publishing thresholds without evidence class; deferring thresholds entirely to the physical phase | Downstream feasibility work needs numeric targets, but unlabelled estimates get mistaken for measurements | [ppa-acceptance-thresholds.md](ppa-acceptance-thresholds.md) | REQ-PPA-001…007 | Feasibility analysis results (OI-1, OI-2) | Proposed |

## 2. Rejected-alternative summary (quick reference)

| Rejected | Decision | Class of reason |
| --- | --- | --- |
| Hardened MIPI CSI-2 D-PHY, soft LVDS CSI-2, sub-LVDS/HiSPi | D-001, D-010 | Not implementable in an open PDK without analog content |
| External DDR/LPDDR, QSPI PSRAM buffer | D-011 | Not implementable / does not remove the constraint it would justify |
| Production ISP, compression | D-012 | Scope and missing acceptance criteria |
| Full or double on-chip frame buffer | D-006 | 19–38× over the SRAM budget |
| Zero-elasticity streaming | D-006 | No service margin |
| BT.656 embedded sync, 16-bit parallel | D-001 | Complexity or pad cost without benefit |
| Y8, YUV422, RGB888, raw Bayer | D-003 | Needs ISP, or costs bandwidth without benefit |
| AXI4-Lite, AXI4, APB-as-system-bus, TL-UL, bespoke bus | D-013 | Complexity, poor topology fit, tooling dependency, or undocumented |
| Round-robin arbitration, crossbar | D-014 | Erodes the DMA service deadline for no benefit |
| Ibex, PicoRV32, SERV, host-only | D-017 | Memory/toolchain cost, or no autonomous behaviour |
| CAN, SDIO, PWM, RTC, JTAG, USB, Ethernet, audio, duplicate instances | D-018 | No declared scenario requires them |
| On-chip PLL / oscillator | D-021 | Analog content |
| Clock gating, power gating, retention, multi-Vdd | D-024 | Flow and verification risk without a driving requirement |
| Vectored/nested interrupt controller, edge-sensitive sources | D-025 | Complexity and error-proneness |

## 3. Change-control hooks

Any of the following requires a change request with documented impact analysis
before it may enter the design, per the epic's change-control rules:

1. Adding MIPI, DDR, ISP, or compression (D-010, D-011, D-012).
2. Adding a CPU core (D-017) or any peripheral outside D-018.
3. Changing the bus protocol (D-013) or adding a bus master (D-014).
4. Raising the `clk_core` target above 50 MHz or adding a clock domain (D-020,
   D-022).
5. Relaxing any PPA threshold (D-028).
6. Increasing the on-chip SRAM budget above 32 KiB (D-006).
