# Requirement Register and Traceability (Operating-Assumptions Baseline)

| Field | Value |
| --- | --- |
| Document ID | REQ-REG-001 |
| Version | 0.1 |
| Status | **Provisional** — see §1 |
| Story | Select Feasible Reference SoC Operating Assumptions (`5075aab8-b64a-46ff-bce3-e5d9e93a7974`) |
| Sources | [ADR-0001](../architecture/adr/ADR-0001-video-input-interface-and-buffer-strategy.md), [ADR-0002](../architecture/adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md), [decision log](../architecture/decision-log.md), [PPA thresholds](../architecture/ppa-acceptance-thresholds.md), [video timing contract](../architecture/interface-contracts/video-input-timing-contract.md) |

## 1. Provisional status (important)

The prior story delivered the controlled scope, SRS, and governance package as a
**separate documentation artifact that is not present in this repository** (the
repository had no prior commits when this baseline was authored). Consequently:

- The `REQ-*` identifiers below are **provisional allocations** made by this
  story so that decisions are citable now.
- They **must** be merged into the SRS baseline and reconciled — including
  renumbering if the SRS already uses conflicting identifiers — before
  Architecture Freeze. This is tracked as **open item OI-3**.
- No claim is made that these requirements have been reviewed or approved. They
  are `Proposed`.
- Requirement *statements* are normative once approved; the ADRs hold the
  rationale and must not be treated as requirements themselves.

**Additions by the feasibility record.** §12 (REQ-DMA-*, REQ-OBS-*), REQ-BUS-007,
REQ-BUS-008 and REQ-PPA-008 were added by
[FEAS-REC-001](../feasibility/feasibility-record.md). Two of them warrant explicit
attention at review:

- **REQ-BUS-007** places a new obligation on **every** bus slave, not only on the
  DMA. It is the highest-priority adoption decision arising from the feasibility
  analysis.
- **REQ-BUS-008** formalizes an assumption already implicit in ADR-0002 §3.1's
  1.28 µs blocking derivation, so it is a clarification rather than a new
  constraint.

That record also raises three change requests (CR-F-001…003) against published
figures in ARCH-OAB-001, ADR-0001 and ADR-0002. Until those are decided, the
figures in this register that CR-F-001 and CR-F-002 touch — the ingress rate in
REQ-VID-006 and the drain deadline in REQ-BUF-005 — are **known to be optimistic**
and the corrected values are in
[FEAS-BW-001 §4.2](../feasibility/capture-bandwidth-and-buffer-budget.md#42-confirmation-of-the-baselines-published-figures).

Verification-method codes: **I** = inspection/review, **A** = analysis
(arithmetic or budget), **S** = simulation (directed and/or constrained-random),
**F** = formal / structural tooling (lint, CDC, RDC), **P** = physical-flow report
(synthesis, STA, DRC/LVS, power).

## 2. Video input requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-VID-001 | The SoC shall receive video on an 8-bit parallel, single-ended, single-data-rate, source-synchronous digital video port comprising `vid_pclk`, `vid_vsync`, `vid_href`, and `vid_data[7:0]`. No PHY, SerDes, or clock-multiplying receiver shall be implemented. | D-001 | I, S |
| REQ-VID-002 | The video input shall have exactly one RTL implementation path; verification shall drive the same pin-level contract from a testbench video-source BFM. No simulation-only input path shall exist in RTL. | D-002 | I, S |
| REQ-VID-003 | Pixel bytes shall be qualified by `vid_href` assertion within a frame delimited by `vid_vsync`, sampled on a configurable `vid_pclk` edge, with configurable `vid_vsync` and `vid_href` polarities. | D-001 | S |
| REQ-VID-004 | The pixel format shall be RGB565, two bytes per pixel, high byte first, assembled as `{R[4:0],G[5:0],B[4:0]}`; two pixels shall be packed per 32-bit word with the earlier pixel in bits `[15:0]`. | D-003 | S |
| REQ-VID-005 | Active frame geometry shall be 640 × 480 by default and shall be elaboration-time parameterizable (`VID_WIDTH`, `VID_HEIGHT`, 8 … 1024) and run-time configurable (`CFG.WIDTH`, `CFG.HEIGHT`) so regressions may use reduced geometry. | D-004 | I, S |
| REQ-VID-006 | The video front end shall support 30 fps nominal operation with `vid_pclk` of 24 MHz nominal and shall be timed for 25 MHz maximum, corresponding to 18.43 MB/s average and 24 MB/s peak ingress. | D-005 | A, P, S |
| REQ-VID-007 | The video front end shall detect and report short lines, long lines, odd byte counts, line-count mismatches, `vid_href` assertion during vertical blanking, and sub-minimum blanking intervals, per rules Q5–Q11 of the timing contract. | D-008 | S |
| REQ-VID-008 | No flow control shall be applied to the sensor. On any frame-fatal error the remainder of the frame shall be discarded, `frame_done` shall not be asserted for that frame, and capture shall resynchronize automatically at the next frame boundary without host intervention. | D-008 | S |
| REQ-VID-009 | Pixel data shall cross from `clk_pix` to `clk_core` only through an asynchronous FIFO with gray-coded pointers and two-flop pointer synchronizers (CDC-1). No other multi-bit crossing of pixel data shall exist. | D-022 | F, S |
| REQ-VID-010 | All error conditions shall be reported by sticky write-1-to-clear status bits with enableable interrupts, and shall be counted by saturating counters that assert a saturation flag rather than wrapping. Counters shall be clearable only by explicit write or reset. | D-008 | S |

## 3. Buffering requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-BUF-001 | All video buffering shall be on chip. The design shall contain no external-memory interface. | D-011 | I |
| REQ-BUF-002 | Buffering shall be a two-stage limited-streaming structure: a 32 × 32-bit asynchronous CDC FIFO in the video front end and a circular ring buffer of ≤ 16 KiB in on-chip SRAM. Total on-chip SRAM shall not exceed 32 KiB. No complete frame shall ever be resident on chip. | D-006 | I, A, P |
| REQ-BUF-003 | On CDC-FIFO or ring overflow the design shall discard the remainder of the current frame, set the corresponding sticky status bit, increment the corresponding saturating counter, raise the corresponding interrupt, and resynchronize at the next frame boundary. The ring policy shall be drop-newest: the hardware write pointer shall never advance past the consumer read pointer. Reaching `SLICE_LIMIT` in single-shot mode shall be reported as normal completion (`SLICE_DONE`) and shall not set `RING_OVF`. | D-008, D-009 | S |
| REQ-BUF-004 | The video front end shall provide skip-only decimation: horizontal ÷{1,2,4,8}, vertical ÷{1,2,4,8}, frame ÷{1,2,4,8}. No filtering, averaging, binning, or other pixel-value processing shall be implemented. | D-007 | S |
| REQ-BUF-005 | The interconnect and DMA shall guarantee video-DMA service such that the CDC FIFO cannot exceed its 5.33 µs worst-case drain deadline under worst-case arbitration; video-DMA bus occupancy shall not exceed 25 % of `clk_core` bandwidth. | D-014 | A, S |
| REQ-BUF-006 | Continuous full-rate (18.43 MB/s) capture in silicon shall not be claimed. Full-rate operation shall be demonstrated as a bounded single-shot slice in silicon and as continuous streaming in simulation only; continuous silicon operation shall be demonstrated with decimation. | D-009 | I, S |

## 4. Scope-exclusion requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-SCP-001 | Hardened MIPI CSI-2, any MIPI D-PHY, and any LVDS/sub-LVDS serial sensor receiver are excluded. No RTL, pin, register field, or documentation placeholder for them shall exist. | D-010 | I |
| REQ-SCP-002 | External DDR/LPDDR memory, any external memory controller, and any external memory PHY are excluded. | D-011 | I |
| REQ-SCP-003 | Production image-signal-processing functions (demosaic, auto-white-balance, auto-exposure control loops, gamma, lens-shading correction, denoise, sharpening) and video compression are excluded. | D-012 | I |
| REQ-SCP-004 | The peripheral set is closed. CAN, SDIO/eMMC, PWM, RTC, JTAG debug, USB, Ethernet, audio, display controllers, and duplicate peripheral instances are excluded. Any addition requires an approved change request with area, timing, pad-count, and verification impact analysis. | D-018 | I |

## 5. Control-plane requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-CTL-001 | The control plane shall be a hardwired Control & Sequencing Unit (FSM). No CPU core, instruction memory, or boot ROM shall be implemented in the baseline. | D-017 | I, S |
| REQ-CTL-002 | A UART-to-bus bridge shall expose the complete register map and on-chip SRAM to an off-chip host using a framed command protocol with a length field and a checksum. Host-side register sequences constitute the project's firmware-equivalent deliverables. | D-017 | S |
| REQ-CTL-003 | The CSU shall implement the boot sequence of ADR-0002 §4.3 (AON release, core release, strap sampling, peripheral reset release and sensor power-up delay, optional I2C descriptor replay, VFE/DMA programming, arm, `BOOT_DONE`) and shall report `BOOT_ERR` with a distinguishable cause on any step failure, halting in a state whose status remains readable. | D-017 | S |
| REQ-CTL-004 | Every block shall follow the register conventions of ADR-0002 §4.4: `INTR_STATE` (RW1C), `INTR_ENABLE`, `INTR_TEST`; explicit per-field access class; reserved fields read 0 and ignore writes; and a single machine-readable register description as the source of truth for RTL, documentation, and host headers. | D-026, D-027 | I, F |
| REQ-CTL-005 | Interrupt service responsibility shall be explicit: the CSU shall handle capture re-arm after overflow, and all other sources shall be serviced by the host. Ownership of the watchdog pet shall be selected by a register bit, not by convention. | D-017, D-019 | I, S |

## 6. Interconnect requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-BUS-001 | The system interconnect shall implement Wishbone B4 Classic Standard single cycles with 32-bit data, 32-bit byte address, and `SEL[3:0]` byte selects. Burst extensions and registered-feedback/pipelined mode shall not be used. | D-013 | I, F, S |
| REQ-BUS-002 | The interconnect shall support two masters — video DMA (M1) and CSU/host bridge (M0) — with fixed priority M1 > M0, and the slave set listed in ADR-0002 §3.2. Worst-case M0 blocking shall not exceed 1.28 µs at 50 MHz. | D-014 | A, S |
| REQ-BUS-003 | The interconnect shall return `ERR` for unmapped addresses, for register-slave accesses with `SEL != 4'hF`, and for cycles unacknowledged for more than 64 `clk_core` cycles. SRAM shall support arbitrary byte selects. | D-015 | S |
| REQ-BUS-004 | Address decoding shall use 4 KiB granularity with region selected by `ADR[31:28]` and block by `ADR[15:12]`. No address aliasing shall exist; all decoded bits shall be compared. | D-016 | S |
| REQ-BUS-005 | Arbitration shall not be round-robin or otherwise capable of delaying a video-DMA request beyond the CDC-FIFO drain deadline of REQ-BUF-005. | D-014 | A, S |
| REQ-BUS-006 | Bus error events (unmapped, illegal width, timeout) shall raise the `sys_bus_timeout` interrupt and be recorded with the faulting address in a status register. | D-015 | S |
| REQ-BUS-007 | Every bus slave shall acknowledge a Wishbone Classic Standard single cycle within 4 `clk_core` cycles in normal operation. No slave shall insert wait states whose duration depends on another clock domain, on an external interface, or on data availability; such operations shall be **posted** (the bus cycle completes immediately and completion is reported by status and/or interrupt). The 64-cycle timeout of REQ-BUS-003 is an error backstop and shall not be relied on as a service bound. | D-029 | A, S, F |
| REQ-BUS-008 | The arbiter shall retain the current master's grant for as long as that master asserts `CYC`. The video DMA shall drain the CDC FIFO in uninterrupted multi-word runs and shall limit a single run to 32 words, bounding worst-case M0 blocking at 1.28 µs at 50 MHz. | D-029 | A, S |

## 7. Peripheral requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-PER-001 | A UART shall provide 8N1 framing, a programmable divider supporting up to 1 Mbaud, 8-deep transmit and receive FIFOs, watermark interrupts, and framing/overrun error status. It shall also carry the host bus bridge of REQ-CTL-002. | D-018 | S |
| REQ-PER-002 | An I2C master shall support single-master operation, 7-bit addressing, 100 kHz and 400 kHz, tolerance of slave clock stretching with a timeout, and NACK/timeout status. Slave mode, 10-bit addressing, and multi-master arbitration are excluded. | D-018 | S |
| REQ-PER-003 | An SPI master shall support modes 0 and 3, MSB-first transfer, a clock divider with a maximum of `clk_core`/4, one chip select, a DMA-fed transmit streaming path, and a full-duplex register path. | D-018 | S |
| REQ-PER-004 | An 8-pin GPIO block shall provide per-pin direction, output value, synchronized input value with two-flop synchronizers, and configurable edge-detect interrupts. | D-018 | S |
| REQ-PER-005 | A timer shall provide a 32-bit up counter with prescaler and one compare-match interrupt. | D-018 | S |
| REQ-PER-006 | A watchdog in the always-on domain shall provide a 32-bit counter with prescaler on `clk_aon`, a stage-1 warning interrupt at threshold T1, a stage-2 system reset request at threshold T2 > T1, a pet mechanism requiring a fixed magic value, and a write-once-until-AON-reset enable lock. | D-019 | S |
| REQ-PER-007 | The peripheral set defined by REQ-PER-001 … REQ-PER-006 plus the reset/clock manager and interrupt controller is complete. No additional peripheral shall be implemented without an approved change request. | D-018 | I |

## 8. Interrupt requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-INT-001 | An interrupt controller shall aggregate the 16 level-sensitive sources listed in ADR-0002 §7 into a single interrupt to the CSU and an external interrupt pin, providing per-source enable, sticky RW1C status, and a raw-status view for polling. | D-025 | S |
| REQ-INT-002 | All interrupt sources shall be level-sensitive and shall remain asserted until their source condition is cleared. Edge-only sources shall not be used. | D-025 | S |
| REQ-INT-003 | Interrupt IDs shall be fixed once published; new sources take the next free ID and existing IDs shall never be reused or renumbered. Error-class sources shall be enabled at reset; event-class sources shall be masked at reset. | D-025 | I, S |

## 9. Clocking requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-CLK-001 | The design shall have exactly three mutually asynchronous clock domains: `clk_core` (50 MHz target, 25 MHz minimum functional), `clk_pix` (≤ 25 MHz, sensor-sourced), and `clk_aon` (32.768 kHz). No block shall assume a fixed phase or frequency relationship between them. | D-020 | I, F, P |
| REQ-CLK-002 | All clocks shall be supplied externally. No PLL, DLL, or on-chip oscillator shall be implemented. | D-021 | I |
| REQ-CLK-003 | Every clock-domain crossing shall appear in the CDC table of ADR-0002 §6.2. Multi-bit crossings shall use only asynchronous FIFOs or handshake-qualified quasi-static buses. No combinational logic shall exist between synchronizer stages, and synchronizers shall be identifiable to CDC tooling and constrained as timing exceptions. | D-022 | F |
| REQ-CLK-004 | The baseline shall contain no fine-grain clock gating, power gating, retention, or multiple voltage domains. Coarse per-block clock enables in the clock manager are permitted. | D-024 | I, P |

## 10. Reset requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-RST-001 | The design shall have two reset domains, `rst_aon_n` and `rst_core_n`, each asserted asynchronously and deasserted synchronously in every destination clock domain, including a dedicated reset synchronizer for the `clk_pix` front end. | D-023 | S, F |
| REQ-RST-002 | A reset-cause register in the always-on domain shall distinguish power-on/external, watchdog-bite, and host-requested resets, shall survive core reset, and shall be cleared only by explicit write or AON reset. | D-023 | S |
| REQ-RST-003 | A watchdog bite shall reset the core domain only; the always-on domain, the reset-cause register, and the watchdog configuration shall survive it so the cause remains diagnosable. | D-019 | S |

## 11. PPA requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-PPA-001 | Timing thresholds per [PPA §REQ-PPA-001](../architecture/ppa-acceptance-thresholds.md#req-ppa-001--timing). | D-028 | P |
| REQ-PPA-002 | Area thresholds (≤ 70 kGE logic, ≤ 1.5 mm² core) per PPA §REQ-PPA-002. | D-028 | A, P |
| REQ-PPA-003 | Memory-capacity limits (≤ 32 KiB total, ≤ 16 KiB ring) per PPA §REQ-PPA-003. | D-006 | I, P |
| REQ-PPA-004 | Power threshold (≤ 60 mW estimated) per PPA §REQ-PPA-004. | D-028 | P |
| REQ-PPA-005 | Throughput acceptance per PPA §REQ-PPA-005, including zero dropped frames in the declared profiles and verified overflow recovery under deliberate starvation. | D-009 | A, S |
| REQ-PPA-006 | Physical-verification acceptance (DRC/LVS/antenna/density clean, waivers documented, LVS waiver-free) per PPA §REQ-PPA-006. | D-028 | P |
| REQ-PPA-007 | Implementation-robustness acceptance (≤ 50 % first-iteration utilization, lint/CDC/RDC clean, reproducible run) per PPA §REQ-PPA-007. | D-028 | F, P |
| REQ-PPA-008 | The SDC shall program a `clk_core` clock uncertainty of at least the sum of the enumerated uncertainty terms (external oscillator jitter, post-CTS skew allowance, on-chip-variation allowance). Permitted timing exceptions shall be limited to the enumerated crossings CDC-1…CDC-4 and RDC-1; any additional exception requires written justification and architecture-owner approval. | D-031 | I, P |

## 12. DMA service and observability requirements

Added by the feasibility record
([FEAS-REC-001](../feasibility/feasibility-record.md)). These requirements are
**Proposed**; they quantify obligations that the operating-assumptions baseline
stated qualitatively, or that its own arithmetic implied without stating.

### 12.1 DMA service

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-DMA-001 | The video DMA shall sustain at least **20.41 MB/s** (one active line's payload per line period at the timed-maximum `vid_pclk`) and shall be capable of at least **25.00 MB/s** instantaneous burst egress. Egress capability shall exceed worst-case peak ingress by at least **2.00×**. | D-029 | A, S, P |
| REQ-DMA-002 | The DMA shall raise a FIFO drain request at a configurable or fixed occupancy threshold not exceeding **8 words**; the baseline threshold shall be **4 words**. Worst-case FIFO occupancy shall remain strictly below the usable FIFO depth under all declared profiles. | D-029 | A, S |
| REQ-DMA-003 | The enumerated worst-case latency from CDC-FIFO occupancy crossing the drain threshold to the DMA's first data phase shall not exceed **10 `clk_core` cycles**, comprising pointer synchronization, DMA request issue, arbiter decision, and completion of one in-flight low-priority bus cycle. | D-029 | A, S |
| REQ-DMA-004 | A service-jitter allowance of **50 `clk_core` cycles** shall be carried on top of REQ-DMA-003, giving a total budgeted grant latency of **60 cycles (1.20 µs at 50 MHz)**. The maximum acceptable service latency before CDC-FIFO overflow is **4.32 µs (216 `clk_core` cycles at 50 MHz)**, measured from the drain-request threshold. | D-029 | A, S |
| REQ-DMA-005 | A single uninterrupted DMA drain run shall be limited to **32 words**. | D-029 | A, S |
| REQ-DMA-006 | Aggregate bus utilization across all masters shall not exceed **40 %** of `clk_core` bandwidth. Within that, the CSU/host master (M0) is allocated no more than **10 %**; host-side register-access sequences shall be written to respect that allocation. | D-029 | A, S |
| REQ-DMA-007 | Worst-case observed CDC-FIFO occupancy shall not exceed **50 % of usable depth** in any declared profile. Meeting "no overflow" alone shall not be accepted as meeting this requirement. | D-029 | A, S, P |
| REQ-DMA-008 | Egress link utilization shall not exceed **80 %** of the link's line rate in any continuous silicon profile. | D-029 | A, S |
| REQ-DMA-009 | Error recovery shall distinguish two classes. **Self-recovering:** CDC-FIFO overflow, ring overflow, and all VFE frame-fatal errors shall discard to the end of the current frame and resynchronize automatically at the next frame boundary without host intervention. **Host-intervention required:** a DMA bus error or bus timeout shall abort the frame, disarm capture, and leave capture disarmed until the host re-arms it, so that a misconfigured DMA cannot generate an unbounded error storm at frame rate. | D-029 | S |

### 12.2 Observability instrumentation

These exist so that the service margins asserted by REQ-DMA-001…008 are
**measurable** rather than only predicted. Without them, six of the pass/fail
criteria in [FEAS-DMA-001 §8](../feasibility/dma-service-and-arbitration-budget.md#8-measurable-no-overrun-criteria-passfail)
have no silicon evidence path, and a counter of overflow *events* only reports that
the margin already reached zero.

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-OBS-001 | The VFE shall provide a readable `FIFO_HWM` register recording the maximum CDC-FIFO occupancy observed since the last clear, and the DMA shall provide an equivalent `RING_HWM` register for ring fill level. Both shall saturate rather than wrap and shall be cleared only by explicit write or reset. | D-030 | S, P |
| REQ-OBS-002 | The DMA shall provide a readable `GRANT_LAT_MAX` register recording the maximum observed latency in `clk_core` cycles from drain-request assertion to first data phase, and a `STATUS.FIFO_HIGH` bit set when CDC-FIFO occupancy reaches 75 % of usable depth. | D-030 | S, P |
| REQ-OBS-003 | The DMA shall provide a `DMA_BUSY_CYC` saturating counter of `clk_core` cycles during which it held the bus grant, so that bus-occupancy compliance with REQ-BUF-005 and REQ-DMA-006 can be measured in silicon and not only in simulation. | D-030 | S, P |

## 13. Flow and PDK requirements

| ID | Requirement | Source | Method |
| --- | --- | --- | --- |
| REQ-FLW-001 | The design shall be implementable end-to-end with an open PDK, open standard-cell library, and open-source synthesis, place-and-route, physical-verification, and STA tooling. | Epic scope | I, P |
| REQ-FLW-002 | RTL shall use the synthesizable SystemVerilog subset accepted by the selected open synthesis tool version; SystemVerilog-to-Verilog conversion is permitted within the flow. | Epic scope | F |
| REQ-FLW-003 | The design shall contain no analog or mixed-signal content: no PLL, PHY, ADC, DAC, bandgap, or analog IP. | D-021 | I |
| REQ-FLW-004 | The design shall use a single core supply and a single IO supply, with no multi-Vdd, power gating, or retention. | D-024 | I, P |
| REQ-FLW-005 | On-chip memory shall use only open-PDK/open-compiler SRAM macros. No third-party or encrypted IP shall be integrated. | D-006 | I |

## 14. Traceability matrix

Downstream columns are **planned** artifacts; they are populated as those
artifacts are created. "—" means the requirement is satisfied by documentation or
flow evidence rather than a specific RTL block.

| Requirement | Decision | Planned RTL block | Planned verification evidence | Planned signoff evidence |
| --- | --- | --- | --- | --- |
| REQ-VID-001 … 005 | D-001…D-004 | `vfe_capture` (qualification FSM, byte assembler) | Directed BFM tests; polarity/geometry sweep; golden-model compare | Lint, synthesis report |
| REQ-VID-006 | D-005 | `vfe_capture`, `video_dma` | Full-rate Profile C regression | STA report (`clk_pix` 25 MHz) |
| REQ-VID-007, 008, 010 | D-008 | `vfe_capture`, `vfe_status` | Error-injection suite (Q5–Q11), counter/status checks, assertions A2–A6, A11, A12 | Coverage report |
| REQ-VID-009, REQ-CLK-003 | D-022 | `vfe_cdc_fifo`, synchronizer cells | CDC tool run; assertion A9, A14 | CDC/RDC report with waiver list |
| REQ-BUF-001 … 006 | D-006…D-011 | `video_dma`, `sram_ctrl` | Starvation/overflow suite; drop-newest invariant A10; slice-mode A13 | Memory-budget analysis, area report |
| REQ-SCP-001 … 004 | D-010…D-012, D-018 | — (absence is the requirement) | Block-list inspection; pin-list inspection | Architecture review record |
| REQ-CTL-001 … 005 | D-017, D-019, D-026 | `csu`, `uart_wb_bridge` | Boot-sequence tests incl. strap and I2C-NACK failure paths | Architecture review record |
| REQ-BUS-001 … 006 | D-013…D-016 | `wb_arbiter`, `wb_decoder` | Protocol assertions; unmapped/illegal-width/timeout tests; arbitration worst-case test | Lint, formal protocol check |
| REQ-PER-001 … 007 | D-018 | `uart`, `i2c_master`, `spi_master`, `gpio`, `timer`, `wdt_aon` | Per-block directed + randomized tests; loopback and external-model tests | Block-level coverage reports |
| REQ-INT-001 … 003 | D-025 | `intc` | Per-source assert/enable/clear matrix test | Coverage report |
| REQ-CLK-001, 002, 004 | D-020, D-021, D-024 | `clkrst_mgr` | Multi-frequency simulation set | STA/SDC review, clock-tree report |
| REQ-RST-001 … 003 | D-019, D-023 | `clkrst_mgr`, `wdt_aon` | Reset-release, reset-cause, and watchdog-bite tests | RDC report |
| REQ-PPA-001 … 007 | D-028 | whole SoC | Throughput regressions | STA, area, power, DRC/LVS, utilization reports |
| REQ-PPA-008 | D-031 | whole SoC | — (constraint review) | SDC review, post-CTS skew report, post-route STA |
| REQ-BUS-007, 008 | D-029 | `wb_arbiter`, every slave, `wdt_aon` shadow, `uart`, `i2c_master`, `spi_master` | Slave ACK-latency assertion per slave; arbitration worst-case test; posted-access tests | Bus-monitor occupancy report |
| REQ-DMA-001 … 009 | D-029 | `video_dma`, `wb_arbiter` | Criteria P1–P17 and negative criteria N1–N8 of FEAS-DMA-001 §8 | Bus-occupancy and latency reports |
| REQ-OBS-001 … 003 | D-030 | `vfe_status`, `video_dma` | High-water-mark and grant-latency read-back tests; cross-check against the golden model | Silicon margin measurement |
| REQ-FLW-001 … 005 | Epic scope, D-021, D-024 | whole SoC | Tool-version-pinned reproducible run | Release archive checklist |

## 15. Consumption by downstream stories

| Story | Requirements it must treat as fixed input |
| --- | --- |
| Top-level SoC architecture | REQ-BUS-002/004, REQ-INT-001/003, REQ-CLK-001, REQ-RST-001, REQ-PER-001…007 (block list, address map, interrupt map) |
| Feasibility analysis | REQ-BUF-002/005, REQ-VID-006, REQ-CLK-001, REQ-PPA-001…007, open items OI-1, OI-2 — **delivered as [FEAS-REC-001](../feasibility/feasibility-record.md)**, which adds REQ-DMA-001…009, REQ-OBS-001…003, REQ-BUS-007/008, REQ-PPA-008 and open items OI-7…OI-10 |
| Microarchitecture and verification planning | Video timing contract in full, REQ-VID-003/004/007/008/010, REQ-CLK-003, REQ-CTL-004, **REQ-DMA-002/003/005/009, REQ-OBS-001…003, REQ-BUS-007/008** |
| RTL planning | Parameter set (`VID_WIDTH`, `VID_HEIGHT`, `VID_BYTES_PER_PIXEL`, `VFE_FIFO_DEPTH`, `RING_BYTES`), block list, REQ-BUS-001/003, REQ-FLW-002, **drain-request threshold of 4 words (REQ-DMA-002)** |
| Physical-flow epic | REQ-PPA-001…008, the observation points and risk register of [FEAS-PPA-001](../feasibility/ppa-validation-assumptions-and-handoff.md) — **and its prerequisite register, which is entirely unsatisfied** |
