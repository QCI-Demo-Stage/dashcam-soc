# ADR-0002 — Control plane, bus protocol, peripheral baseline, and clock assumptions

| Field | Value |
| --- | --- |
| ADR ID | ADR-0002 |
| Status | **Proposed** (awaiting Architecture Freeze gate approval) |
| Story task | `839a9ab0-dcdf-4397-ad21-733e8d8a8764` — Select control, bus, peripheral, and clock baseline |
| Decision owner | Architecture owner (human) — this ADR records analysis and a recommendation; approval is a human gate action |
| Related | [ADR-0001](ADR-0001-video-input-interface-and-buffer-strategy.md), [operating-assumptions-baseline.md](../operating-assumptions-baseline.md), [decision-log.md](../decision-log.md) |
| Requirements created | REQ-CTL-001 … REQ-CTL-005, REQ-BUS-001 … REQ-BUS-006, REQ-PER-001 … REQ-PER-007, REQ-INT-001 … REQ-INT-003, REQ-CLK-001 … REQ-CLK-004, REQ-RST-001 … REQ-RST-003, REQ-SCP-004 |

## 1. Context

The video subsystem selected in ADR-0001 needs a control plane that can
configure a sensor, arm and service capture, move data, report errors, and be
driven by a human or a host script — while adding as little area, schedule, and
verification risk as possible. Constraints inherited from the baseline:

- Open PDK, open flow, no analog content, all clocks external (REQ-FLW-001…005).
- ≤ 32 KiB on-chip SRAM total, of which up to 16 KiB is the video ring
  (REQ-BUF-002) — so there is little room for instruction/data memory.
- Bus service must guarantee the video DMA's 5.33 µs drain deadline with the
  ≈ 20 % occupancy computed in [ADR-0001 §6](ADR-0001-video-input-interface-and-buffer-strategy.md#6-quantified-service-and-buffer-analysis).
- Scope discipline is the epic's primary objective: the peripheral set must be a
  *minimum* set, not a candidate list.

## 2. Bus protocol selection

### 2.1 Candidates

| # | Candidate | Signal/protocol complexity | Fit for 2 masters + 12 slaves | Open documentation & tooling | Verification impact | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| U1 | **Wishbone B4, Classic Standard cycles, 32-bit** | Low — `CYC/STB/WE/ADR/DAT/SEL/ACK/ERR` | Good — trivially arbitrated, `ERR` for decode/timeout | Freely published specification, no licence terms, dominant in the open-PDK / open-flow ecosystem | Low — a handful of protocol assertions; simple monitor/scoreboard | **Selected** |
| U2 | AXI4-Lite | Medium-high — 5 independent channels, per-channel handshakes, write-response ordering | Good | Open specification, licence terms attached | Medium-high — channel-independence corner cases dominate protocol verification | Rejected — channel machinery buys nothing at 20 % occupancy and single-word transfers |
| U3 | AXI4 (full, bursts) | High | Overkill | As above | High | Rejected — bursts/outstanding IDs unnecessary; large area |
| U4 | APB (APB3/APB4) | Lowest | Poor — designed as a peripheral bus behind a bridge; no native multi-master, poor fit for SRAM/DMA traffic | Open specification | Low | Rejected as the *system* bus; the topology instead exposes peripherals directly on Wishbone, avoiding a bridge entirely |
| U5 | TileLink Uncached Lightweight (TL-UL), as used by OpenTitan | Medium — A/D channels, opcodes, masks, sizes, source IDs | Good, and proven | Open, with a strong reference implementation | Medium — richer protocol state to check; ecosystem tooling assumes OpenTitan's generator stack | Rejected for this project — see §2.2 |
| U6 | OBI / custom minimal handshake bus | Lowest | Adequate | Weak or none | Low, but non-comparable | Rejected — "documented bus protocol" is a requirement; a bespoke bus forfeits reusable checkers and reviewer familiarity |

### 2.2 Divergence from the OpenTitan reference

OpenTitan (<https://github.com/lowRISC/opentitan>) is used throughout this
project as the reference for conventions, block structure, and documentation
style. It uses TL-UL. This project nonetheless selects Wishbone B4 because:

1. The open-PDK implementation ecosystem this project targets (harnesses,
   example integrations, reusable open peripheral cores) is predominantly
   Wishbone, so integration effort and third-party core reuse both favour U1.
2. TL-UL's value (uniform sizes/masks, source IDs, scalable crossbars,
   integrity-protected variants) is realised at a scale — many masters, security
   domains, integrity checking — this reference SoC explicitly does not have.
3. TL-UL in practice comes with OpenTitan's generator/tooling stack; adopting a
   fragment of that stack without the rest adds dependency risk to a small team.

What is retained from OpenTitan is more valuable than the bus choice: the
**comportability-style register and interrupt conventions** (§4.4), the CDC
enumeration discipline (§6), the always-on watchdog bark/bite model (§5.6), and
the per-block documentation structure.

### 2.3 Selected bus definition

| Property | Value | Requirement |
| --- | --- | --- |
| Protocol | Wishbone B4, Classic Standard (non-pipelined) single read/write cycles | REQ-BUS-001 |
| Data width | 32 bit; byte selects `SEL[3:0]` | REQ-BUS-001 |
| Address | 32-bit byte address, word-aligned for register accesses | REQ-BUS-001 |
| Bursts | None in the baseline (no `CTI/BTE` burst extensions, no registered feedback) | REQ-BUS-001 |
| Error response | `ERR` asserted for unmapped address, illegal access width to a register slave, or arbitration/slave timeout | REQ-BUS-003 |
| Access-width rule | Register slaves accept full-word accesses only (`SEL == 4'hF`); other patterns return `ERR`. SRAM supports arbitrary `SEL` | REQ-BUS-003 |
| Timeout | A cycle without `ACK`/`ERR` for > 64 `clk_core` cycles is terminated with `ERR` and raises `sys_bus_timeout` | REQ-BUS-003 |
| Decode granularity | 4 KiB per block, sparse decode, no address aliasing (unmapped bits are decoded, not ignored) | REQ-BUS-004 |
| Topology | Single shared bus with a 2-master arbiter and a flat address decoder/mux; no crossbar | REQ-BUS-002 |

## 3. Master/slave roles

### 3.1 Masters

| ID | Master | Purpose | Priority |
| --- | --- | --- | --- |
| M0 | **Control & Sequencing Unit (CSU) / host-bridge port** — the CSU FSM and the UART-to-bus bridge share this port through a mux | Register configuration, status polling, ring read-out, sensor-config sequencing | Low |
| M1 | **Video DMA** | Drains the VFE CDC FIFO into the SRAM ring; optionally feeds the SPI egress path | High |

Arbitration: **fixed priority, M1 > M0, with bounded blocking** (REQ-BUS-002).
Justification and worst case `[CALC]`:

- DMA transactions are single 32-bit words; the longest uninterrupted DMA run is
  a full FIFO drain of 32 words ⇒ 64 `clk_core` cycles ⇒ **1.28 µs** maximum M0
  stall at 50 MHz. Bounded and harmless for a polling/configuration master.
- DMA occupancy is ≈ 20 %, so M0 has ≈ 80 % of the bus available.
- Round-robin was considered and rejected: it would let a host burst delay the
  FIFO drain, eroding the 5.33 µs deadline margin for no benefit (REQ-BUS-005).

### 3.2 Slaves and provisional address allocation

Allocation **policy** (normative): one 4 KiB window per block; region selected by
`ADR[31:28]`; block selected by `ADR[15:12]`; register offset in `ADR[11:0]`;
every unmapped address returns `ERR`.

The concrete map below is **provisional** — the authoritative address map is owned
by the top-level architecture document, which takes this allocation as its input
(REQ-BUS-004).

| Base | Size | Slave | Clock domain | Notes |
| --- | --- | --- | --- | --- |
| `0x0000_0000` | 32 KiB | On-chip SRAM | `clk_core` | Includes the video ring (`RING_BASE`, ≤ 16 KiB) and descriptor/scratch space |
| `0x1000_0000` | 4 KiB | VFE (video front end) | `clk_core` (config crosses to `clk_pix`) | Geometry, polarity, decimation, status, counters |
| `0x1000_1000` | 4 KiB | Video DMA | `clk_core` | Ring base/size, pointers, `SLICE_LIMIT`, status |
| `0x1000_2000` | 4 KiB | Interrupt controller (INTC) | `clk_core` | 16 sources |
| `0x1000_3000` | 4 KiB | Reset/clock manager | `clk_core` | Reset cause, block resets, block clock enables |
| `0x1000_4000` | 4 KiB | Timer | `clk_core` | 32-bit counter + compare |
| `0x1000_5000` | 4 KiB | Watchdog (register shadow) | `clk_core` ↔ `clk_aon` | Config/pet path crosses to AON |
| `0x1000_6000` | 4 KiB | CSU | `clk_core` | ID/version, sequence control, boot status |
| `0x2000_0000` | 4 KiB | UART | `clk_core` | Debug console + bus bridge control |
| `0x2000_1000` | 4 KiB | I2C master | `clk_core` | Sensor configuration |
| `0x2000_2000` | 4 KiB | SPI master | `clk_core` | Egress sink |
| `0x2000_3000` | 4 KiB | GPIO (8) | `clk_core` | Straps, LEDs, sensor reset/enable |
| all other | — | unmapped | — | `ERR` + `sys_bus_timeout` interrupt |

## 4. Control-plane selection

### 4.1 Candidates

| # | Candidate | Area `[EST]` | Extra dependencies | Verification impact | Outcome |
| --- | --- | --- | --- | --- | --- |
| C1 | **Hardwired Control & Sequencing Unit (FSM) + UART-to-bus bridge; no CPU** | ~3–6 kGE | None | Low — FSM state coverage; the host path is a protocol bridge | **Selected** |
| C2 | Ibex RISC-V core (RV32IMC or RV32EC) | ~20–35 kGE plus boot ROM and ≥ 8 KiB instruction memory | RISC-V toolchain, linker scripts, boot ROM, debug module, ISA compliance assumptions | High — adds a software axis to every bug triage; contends with the video DMA for SRAM | Rejected for baseline |
| C3 | PicoRV32 | ~10–18 kGE plus memory | Toolchain, ROM | Medium-high | Rejected for baseline |
| C4 | SERV (bit-serial RISC-V) | ~2–4 kGE plus memory | Toolchain, ROM; ~30–70 cycles per instruction | Medium; too slow for interrupt-rate service | Rejected — the smallest CPU is also the least able to service the control plane |
| C5 | External host only (no on-chip sequencer at all) | ~1 kGE (bridge only) | None | Lowest | Rejected — no autonomous boot/configuration behaviour to demonstrate; the SoC would not be self-starting |

### 4.2 Selected control plane

**C1 — a hardwired Control & Sequencing Unit (CSU)** (REQ-CTL-001):

- A small FSM that, after reset, performs a fixed boot sequence: release
  peripheral resets → read GPIO straps → optionally run a table-driven I2C
  sensor-configuration sequence from a register-programmed descriptor list →
  program VFE/DMA from their reset defaults or host-written values → arm
  capture → report `BOOT_DONE`/`BOOT_ERR` in the CSU status register.
- All state is reachable and observable through registers; there is no hidden
  microcode and no instruction memory.
- Interrupts are *reported* by the INTC and *serviced* by either the CSU's
  small error-handling states (overflow → re-arm) or the external host
  (REQ-CTL-005).

**Host/"firmware" path** (REQ-CTL-002): a UART-to-Wishbone bridge exposes the
entire register map and SRAM to an off-chip host using a framed command protocol
(read/write/burst-read with a length and a checksum). The project's
"firmware/test sequences" deliverables — initialization, sensor configuration,
DMA operation, interrupt handling, error recovery — are realised as host-side
register sequences replayed over this bridge and reused as directed tests.

**Escalation (open item OI-6):** the project description permits "a lightweight
CPU/soft core **or** FSM controller" but also lists firmware development in a
later phase. Selecting C1 reinterprets "firmware" as host-driven register
sequences. That reinterpretation is a scope judgement and is **escalated to the
architecture owner for explicit confirmation** at the Architecture Freeze gate
rather than being assumed here. If a CPU is required, C2/C3 must be re-costed
against the SRAM budget (REQ-BUF-002) and PPA thresholds, via change control.

### 4.3 Boot and reset sequencing

| Step | Action | Failure handling |
| --- | --- | --- |
| 0 | `rst_aon_n` release: AON domain (WDT, reset manager) becomes active; reset cause latched | — |
| 1 | `rst_core_n` release (synchronized deassertion) | — |
| 2 | CSU samples GPIO straps (post-synchronizer, after a fixed settle count) | Strap parity/illegal combination ⇒ `BOOT_ERR`, halt in a safe state with status readable |
| 3 | CSU releases peripheral resets, then waits a fixed sensor power-up delay | — |
| 4 | Optional I2C sensor-configuration descriptor replay | NACK/timeout ⇒ `BOOT_ERR` + `i2c_cmd_done` error status; capture stays disarmed |
| 5 | Program VFE/DMA; arm capture per strap or host command | — |
| 6 | `BOOT_DONE`; steady state: CSU services `vfe_err`/overflow re-arm, host services everything else | — |

Requirement: REQ-CTL-003. The reset manager retains a reset-cause register
across core reset (power-on, external pin, watchdog bite, host-requested) —
REQ-RST-002.

### 4.4 Register and interrupt conventions (OpenTitan-derived)

- Per-block `INTR_STATE` (write-1-to-clear), `INTR_ENABLE`, `INTR_TEST`
  registers; interrupts are level-signalled to the INTC (REQ-CTL-004,
  REQ-INT-002).
- Access classes stated per field: `RO`, `RW`, `RW1C`, `WO`, `RW-lockable`.
  Reserved fields read 0 and ignore writes.
- One machine-readable register description per block is the single source of
  truth for RTL register files, documentation tables, and host-side headers —
  no hand-maintained duplicates (REQ-CTL-004).
- Every status/error bit is sticky until cleared; every counter saturates and
  reports saturation instead of wrapping silently (REQ-VID-010).

## 5. Peripheral baseline

Selection principle: a peripheral is in the baseline **only** if a declared
demonstration scenario cannot be executed without it (REQ-PER-001…007). Every
other candidate from the project description is deferred behind change control
(REQ-SCP-004).

| Block | Justifying scenario | Minimum specification | Req |
| --- | --- | --- | --- |
| **UART** | Debug/console output **and** the host register-access bridge — without it the chip is unobservable in silicon | 8N1, programmable divider up to 1 Mbaud, 8-deep TX/RX FIFOs, RX/TX watermark interrupts, framing/overrun error status | REQ-PER-001 |
| **I2C master** | Sensor configuration (exposure, format, geometry) — the sensor cannot produce the selected format otherwise | Single master, 7-bit addressing, 100 kHz and 400 kHz, slave clock-stretch tolerance, per-transaction start/stop control, NACK/timeout status. No slave mode, no 10-bit addressing, no multi-master arbitration | REQ-PER-002 |
| **SPI master** | Egress sink for Profile B continuous streaming and slice read-out | Modes 0 and 3, MSB-first, divider (max `clk_core`/4 = 12.5 Mb/s), one chip select, TX-streaming path fed by DMA plus a full-duplex register path | REQ-PER-003 |
| **GPIO (8)** | Boot straps, status indication, sensor reset/enable, external event input | Per-pin direction/output/input, 2-flop input synchronizers, edge-detect interrupt with configurable edge | REQ-PER-004 |
| **Timer** | Frame-interval measurement, boot delays, timeouts | 32-bit up counter, prescaler, one compare/match interrupt | REQ-PER-005 |
| **Watchdog (AON)** | Reliability requirement; recovery from a hung control plane | See §5.6 | REQ-PER-006 |
| **Reset/clock manager** | Reset cause, block resets, coarse block clock enables | See §6.4 | REQ-RST-001 |
| **Interrupt controller** | Aggregation of 16 sources | See §7 | REQ-INT-001 |

### 5.1–5.5 Deferred peripherals (REQ-SCP-004)

| Deferred | Reason |
| --- | --- |
| CAN | Bit-timing, error-state machine, and TEC/REC semantics are a substantial verification project on their own; no baseline scenario needs vehicle-bus traffic |
| SDIO / eMMC | Card protocol, high pin count, and a card model; storage is demonstrated via SPI egress instead |
| PWM | No actuator in any baseline scenario |
| RTC | Timestamping is demonstrated with the AON clock and the 32-bit timer |
| Second I2C/SPI instance | Instance replication adds area without new behaviour |
| JTAG / debug module | The UART bridge provides register and memory access; a debug module also implies a CPU |
| USB, Ethernet, audio, display controller | Not in any declared scenario; each requires PHY-class or protocol-class work |

Adding any of these requires a change request with impact analysis on area,
timing, pad count, and verification effort.

### 5.6 Watchdog role

| Property | Value |
| --- | --- |
| Domain | Always-on (`clk_aon`, `rst_aon_n`) — independent of `clk_core` so a core-clock or core-reset failure cannot disable it |
| Counter | 32-bit on 32.768 kHz with prescaler (range: sub-millisecond to hours) |
| Two-stage response (OpenTitan bark/bite model) | Threshold **T1 → `wdt_warn` interrupt** and sticky status (chance to recover and log); threshold **T2 (> T1) → system reset request** to the reset manager |
| Reset scope of a bite | Resets the core domain; the AON domain, reset-cause register, and the watchdog's own configuration survive so the cause is diagnosable after restart |
| Pet | Write a fixed magic value to `WDOG_PET`; an ordinary write cannot pet the watchdog accidentally |
| Lock | `WDOG_ENABLE` is write-once until the next AON reset (`RW-lockable`), so a runaway control plane cannot disable its own supervisor |
| Ownership | The CSU pets the watchdog in its steady-state loop; when the host takes control, the host pets it. Ownership is a single register bit, not an implicit convention |

Requirement: REQ-PER-006, REQ-RST-003.

## 6. Clocking and asynchronous boundaries

### 6.1 Clock domains and targets

| Domain | Source | Nominal | Timed target | Minimum functional | Purpose |
| --- | --- | --- | --- | --- | --- |
| `clk_core` | External oscillator pin | 50 MHz | **50 MHz** (20.0 ns) | 25 MHz — below this the video DMA loses its 5.33 µs margin | Bus, DMA, SRAM, all peripherals, CSU |
| `clk_pix` | Sensor `vid_pclk` pin | 24 MHz | **25 MHz** (40.0 ns) — timed above nominal for margin | n/a (sensor-defined) | VFE front end up to the CDC FIFO write port |
| `clk_aon` | External 32.768 kHz pin | 32.768 kHz | 32.768 kHz | — | Watchdog, reset manager |

- **No on-chip PLL, DLL, or oscillator** (REQ-CLK-002). All three clocks are
  supplied externally; the demonstration board must provide them (open item
  OI-5). This removes all analog content from the clocking plan and is the main
  reason `clk_core` is specified as a modest 50 MHz.
- The three domains are mutually **asynchronous**; no fixed phase or frequency
  relationship may be assumed by any block (REQ-CLK-001).
- No automatic or manual fine-grain clock gating in the baseline. Coarse
  per-block clock **enables** in the clock manager are permitted for power
  measurement, and any insertion of gating cells is deferred to the physical
  phase if the flow supports it without timing risk (REQ-CLK-004).

### 6.2 Asynchronous boundary candidates

| ID | Crossing | Content | Mechanism | Notes |
| --- | --- | --- | --- | --- |
| **CDC-1** | `clk_pix` → `clk_core` | Pixel data words + end-of-line/end-of-frame markers | **Asynchronous FIFO**, 32 × 32 b, gray-coded pointers, 2-flop pointer synchronizers | The only multi-bit data crossing in the design (ADR-0001 §4.3) |
| **CDC-2** | `clk_core` → `clk_pix` | VFE configuration (geometry, polarity, decimation, enable/arm) | **Quasi-static + handshake**: values written only while capture is disabled, then a single-bit `cfg_valid` crossing with a 2-flop synchronizer and an acknowledge back | Prevents mid-frame configuration tearing; enforced by an assertion that config registers are stable while `FRAME_ACTIVE` |
| **CDC-3** | `clk_aon` ↔ `clk_core` | Watchdog pet (core→AON), bite/warn and reset request (AON→core), config shadow | **Pulse/level handshake with 2-flop synchronizers** in each direction; multi-bit config crosses only via a handshake-qualified shadow register | Extreme frequency ratio (≈ 1500:1) — pulses must be level-extended, not single-cycle, in the core→AON direction |
| **CDC-4** | Asynchronous pad inputs → `clk_core` | `uart_rx`, `gpio_in[7:0]`, `i2c_scl`/`i2c_sda` inputs, `spi_miso`, external reset pin | **2-flop synchronizers**; GPIO and reset additionally filtered/debounced by a counter | Single-bit only; no multi-bit asynchronous pad bundle is permitted |
| **RDC-1** | `rst_aon_n` → `rst_core_n` boundary | Signals crossing between reset domains (watchdog bite, reset cause) | Reset-domain-crossing isolation: source-domain registers held in a defined state and destination-side qualification during asymmetric reset | Reset-domain crossings are analysed as first-class, not as a side effect of CDC |

Rules made binding by REQ-CLK-003:

1. Every crossing must appear in this table; RTL introducing an unlisted crossing
   is a defect, not a design choice.
2. Multi-bit crossings are permitted **only** as asynchronous FIFOs or
   handshake-qualified quasi-static buses. No "it settles eventually" bundles.
3. No combinational logic between a synchronizer's two stages; synchronizer cells
   are marked for CDC tooling and constrained as false paths in STA.

### 6.3 Reset

| Property | Value | Req |
| --- | --- | --- |
| Domains | `rst_aon_n` (AON: watchdog, reset manager, reset cause) and `rst_core_n` (everything else) | REQ-RST-001 |
| Style | Asynchronous assertion, **synchronized deassertion** in the destination clock domain (reset synchronizer per domain, including a `clk_pix` synchronizer for the VFE front end) | REQ-RST-001 |
| Sources of core reset | Power-on/external pin, watchdog bite, host-requested software reset | REQ-RST-002 |
| Reset cause | Latched in the AON domain, readable after restart, cleared only by explicit write or AON reset | REQ-RST-002 |
| Excluded | Retention, power gating, multiple voltage domains, reset sequencing across power islands | REQ-FLW-004 |

### 6.4 Frequency-target justification

`clk_core` = 50 MHz is chosen as the *lowest* frequency that comfortably meets the
service requirement, not the highest the flow might achieve:

- Requirement is 19.6 MB/s sustained DMA ⇒ ≈ 20 % bus occupancy at 50 MHz
  (`[CALC]`, ADR-0001 §6). At 25 MHz occupancy doubles to ≈ 40 % and the FIFO
  deadline margin becomes uncomfortable, hence 25 MHz as the *minimum functional*
  bound.
- Pushing toward 100 MHz would trade schedule and closure risk in an open flow
  with SRAM macros for throughput nothing in the baseline consumes.
- Confirmation of closure at 50 MHz with the selected macros is open item OI-2.

## 7. Interrupt allocation

Sixteen level-sensitive sources are aggregated by the INTC into a single
interrupt output to the CSU (and a pin for an external host). Each source has an
enable and a W1C status bit; the INTC additionally provides a raw-status view for
polling-only operation (REQ-INT-001, REQ-INT-002).

| ID | Source | Block | Class | Meaning |
| --- | --- | --- | --- | --- |
| 0 | `vfe_frame_start` | VFE | Event | Frame start detected |
| 1 | `vfe_frame_done` | VFE | Event | Frame completed with no frame-fatal error |
| 2 | `vfe_err` | VFE | Error | Aggregate of `LINE_LEN_ERR`, `PIX_ALIGN_ERR`, `FRAME_LEN_ERR`, `PROTOCOL_ERR` |
| 3 | `vfe_fifo_ovf` | VFE | Error | CDC FIFO overflow — DMA service deadline missed |
| 4 | `dma_ring_half` | DMA | Event | Ring reached the half/watermark level — consumer should drain |
| 5 | `dma_ring_ovf` | DMA | Error | Ring overflow — consumer service assumption violated |
| 6 | `dma_slice_done` | DMA | Event | Profile A bounded slice complete (normal completion) |
| 7 | `dma_bus_err` | DMA | Error | `ERR` response to a DMA access |
| 8 | `timer_match` | Timer | Event | Compare match |
| 9 | `uart_rx_wm` | UART | Event | RX watermark reached |
| 10 | `uart_tx_wm` | UART | Event | TX watermark/empty |
| 11 | `i2c_cmd_done` | I2C | Event/Error | Transaction complete; error detail (NACK/timeout/stretch-timeout) in block status |
| 12 | `spi_cmd_done` | SPI | Event | Transfer/stream segment complete |
| 13 | `gpio_edge` | GPIO | Event | Configured edge on any enabled pin (per-pin detail in block status) |
| 14 | `wdt_warn` | WDT (AON) | Error | Stage-1 timeout — last chance to log and recover |
| 15 | `sys_bus_timeout` | Bus/decoder | Error | Unmapped access, illegal access width, or slave timeout |

Allocation rules (REQ-INT-003): IDs are fixed once published; new sources take
the next free ID and never re-use or renumber existing ones; error-class sources
are enabled by default at reset, event-class sources are masked at reset.

## 8. Decision

**Selected:**

1. **Bus:** Wishbone B4 Classic Standard, 32-bit, no bursts, `ERR` on unmapped /
   illegal-width / timed-out accesses, 4 KiB decode granularity, single shared
   bus with a 2-master arbiter.
2. **Masters/slaves:** M1 video DMA (high priority, bounded 1.28 µs blocking),
   M0 CSU + UART bus bridge; slaves = SRAM, VFE, DMA, INTC, reset/clock manager,
   timer, WDT shadow, CSU, UART, I2C, SPI, GPIO.
3. **Control plane:** hardwired CSU FSM with a table-driven I2C boot sequence and
   a UART-to-bus bridge for host/"firmware" access; **no CPU core** in the
   baseline (escalated as OI-6).
4. **Peripherals:** UART, I2C master, SPI master, GPIO ×8, 32-bit timer,
   always-on watchdog, reset/clock manager, INTC — and nothing else. CAN, SDIO,
   PWM, RTC, JTAG, USB, Ethernet, audio, and duplicate instances are deferred.
5. **Watchdog:** always-on, two-stage warn→reset, magic-value pet, write-once
   enable lock, reset cause retained across a bite.
6. **Clocks:** `clk_core` 50 MHz target / 25 MHz minimum, `clk_pix` ≤ 25 MHz
   sensor-sourced, `clk_aon` 32.768 kHz; all external, no PLL; four asynchronous
   boundary groups (CDC-1…CDC-4) plus one reset-domain crossing (RDC-1); reset
   asynchronous-assert / synchronized-deassert in two reset domains.
7. **Register conventions:** OpenTitan comportability-style `INTR_*` registers,
   explicit access classes, one machine-readable register source of truth,
   sticky status, saturating counters.

**Consequences:**

- Positive: minimal area and schedule risk, no toolchain or boot-ROM dependency,
  no analog content, a fully register-observable control plane, bounded and
  provable DMA service, and an interrupt/address plan concrete enough for the
  architecture, feasibility, and RTL-planning stories to consume directly.
- Negative / accepted: no on-chip software programmability (control flexibility
  is limited to registers and descriptor tables); every non-trivial control policy
  must be expressed either in the CSU FSM or on the host, which makes late
  behavioural changes more expensive than a CPU would; Wishbone's simplicity
  means no outstanding transactions, so any future high-throughput master would
  need a bus re-evaluation.

**Requirement IDs created:** REQ-CTL-001 … REQ-CTL-005, REQ-BUS-001 …
REQ-BUS-006, REQ-PER-001 … REQ-PER-007, REQ-INT-001 … REQ-INT-003,
REQ-CLK-001 … REQ-CLK-004, REQ-RST-001 … REQ-RST-003, REQ-SCP-004 — defined in
[requirement-register-and-traceability.md](../../requirements/requirement-register-and-traceability.md).
