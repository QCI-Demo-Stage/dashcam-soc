/**
 * Dashcam SOC — feasibility model inputs.
 *
 * EVERY number in this file is an *input*: either a decision taken by the
 * operating-assumptions baseline (ARCH-OAB-001) or an explicitly labelled
 * assumption introduced by the feasibility record (FEAS-REC-001).
 *
 * No derived value belongs here. Derived values live in `model.ts` and are
 * computed from these inputs only, so that the whole workbook is reproducible
 * by running the model.
 *
 * Unit conventions (normative for this workbook):
 *   - `Hz`      : cycles per second, decimal.
 *   - `B`       : bytes, exact integer.
 *   - `KiB`     : 1024 B (binary). Used for storage capacity only.
 *   - `MBps`    : 10^6 bytes per second (decimal). Used for data rates only.
 *   - `us`/`ms` : microseconds / milliseconds.
 *   - `cyc`     : clock cycles of the named clock domain.
 *   - `px`      : pixels. `lines` : raster lines. `words` : 32-bit bus words.
 *
 * Storage is binary (KiB) and rate is decimal (MB/s). This asymmetry is
 * deliberate and matches the source baseline; it is stated so that no reader
 * has to guess which convention a figure uses.
 */

export interface SourceRef {
  /** Document that fixes this input. */
  readonly doc: string;
  /** Evidence class of the input itself. */
  readonly evidence: 'DECISION' | 'ASSUMPTION' | 'FIXED';
  /** Requirement identifiers affected by this input. */
  readonly requirements: readonly string[];
}

export interface Input<T> {
  readonly value: T;
  readonly unit: string;
  readonly note: string;
  readonly source: SourceRef;
}

function input<T>(
  value: T,
  unit: string,
  note: string,
  source: SourceRef,
): Input<T> {
  return { value, unit, note, source };
}

const OAB = (requirements: readonly string[]): SourceRef => ({
  doc: 'ARCH-OAB-001 / ADR-0001 / ADR-0002',
  evidence: 'DECISION',
  requirements,
});

const FEAS = (requirements: readonly string[]): SourceRef => ({
  doc: 'FEAS-REC-001 (this story)',
  evidence: 'ASSUMPTION',
  requirements,
});

// ---------------------------------------------------------------------------
// Pixel format and frame geometry
// ---------------------------------------------------------------------------

export const geometry = {
  bytesPerPixel: input(
    2,
    'B/px',
    'RGB565, high byte first. Fixed 2 B/px keeps word packing trivial.',
    OAB(['REQ-VID-004']),
  ),
  activeWidthPx: input(
    640,
    'px',
    'Active pixels per line (VGA baseline, parameter VID_WIDTH).',
    OAB(['REQ-VID-005']),
  ),
  activeHeightLines: input(
    480,
    'lines',
    'Active lines per frame (parameter VID_HEIGHT).',
    OAB(['REQ-VID-005']),
  ),
  hBlankPclk: input(
    288,
    'cyc(clk_pix)',
    'Horizontal blanking. BFM default from the video timing contract §3.1. ' +
      'RTL must not depend on this value; it exists so the arithmetic is reproducible.',
    OAB(['REQ-VID-006']),
  ),
  vBlankLines: input(
    30,
    'lines',
    'Vertical blanking lines. BFM default from the video timing contract §3.1.',
    OAB(['REQ-VID-006']),
  ),
  pixelsPerWord: input(
    2,
    'px/word',
    'Two RGB565 pixels packed per 32-bit word, earlier pixel in [15:0].',
    OAB(['REQ-VID-004', 'REQ-BUF-005']),
  ),
} as const;

// ---------------------------------------------------------------------------
// Clocks
// ---------------------------------------------------------------------------

export const clocks = {
  pclkNominalHz: input(
    24_000_000,
    'Hz',
    'vid_pclk nominal. Sensor-sourced; the SoC provides no pixel clock.',
    OAB(['REQ-VID-006', 'REQ-CLK-001']),
  ),
  pclkMaxHz: input(
    25_000_000,
    'Hz',
    'vid_pclk timed maximum. All worst-case ingress arithmetic uses this value, ' +
      'not the nominal, because the interface is timed for it.',
    OAB(['REQ-VID-006', 'REQ-CLK-001']),
  ),
  coreTargetHz: input(
    50_000_000,
    'Hz',
    'clk_core target.',
    OAB(['REQ-CLK-001', 'REQ-PPA-001']),
  ),
  coreMinHz: input(
    25_000_000,
    'Hz',
    'clk_core minimum functional bound claimed by ADR-0002 §6.4. This model tests that claim.',
    OAB(['REQ-CLK-001']),
  ),
  aonHz: input(
    32_768,
    'Hz',
    'clk_aon, always-on domain (watchdog, reset manager).',
    OAB(['REQ-CLK-001']),
  ),
} as const;

// ---------------------------------------------------------------------------
// Buffers and memory
// ---------------------------------------------------------------------------

export const buffers = {
  busWidthBytes: input(
    4,
    'B/word',
    '32-bit Wishbone data path and 32-bit SRAM word.',
    OAB(['REQ-BUS-001']),
  ),
  fifoDepthWords: input(
    32,
    'words',
    'Asynchronous CDC FIFO depth (VFE_FIFO_DEPTH), the only clk_pix -> clk_core data crossing.',
    OAB(['REQ-BUF-002', 'REQ-VID-009']),
  ),
  /**
   * A gray-code async FIFO with an extra pointer MSB makes all `fifoDepthWords`
   * entries usable. Implementations that distinguish full/empty by pointer
   * equality alone lose one entry. Worst-case analysis assumes the lossy variant
   * so that the microarchitecture choice cannot invalidate the deadline.
   */
  fifoUsableWordsNominal: input(
    32,
    'words',
    'Usable depth with an extra-MSB pointer scheme (all entries usable).',
    FEAS(['REQ-BUF-002']),
  ),
  fifoUsableWordsWorst: input(
    31,
    'words',
    'Usable depth if the implementation reserves one entry for full/empty disambiguation. ' +
      'Used for every worst-case deadline in this workbook.',
    FEAS(['REQ-BUF-002', 'REQ-DMA-002']),
  ),
  ringBytes: input(
    16_384,
    'B',
    'Video ring buffer in on-chip SRAM (RING_BYTES). Power of two, <= 16 KiB cap.',
    OAB(['REQ-BUF-002', 'REQ-PPA-003']),
  ),
  sramTotalBytes: input(
    32_768,
    'B',
    'Total on-chip SRAM budget. Fixed by REQ-PPA-003; increasing it requires change control.',
    OAB(['REQ-PPA-003', 'REQ-BUF-002']),
  ),
  sramDescriptorScratchBytes: input(
    8_192,
    'B',
    'Descriptor / scratch allocation.',
    OAB(['REQ-PPA-003']),
  ),
  sramReserveBytes: input(
    8_192,
    'B',
    'Unallocated reserve required at Architecture Freeze.',
    OAB(['REQ-PPA-003']),
  ),
  ringCandidateBytes: input(
    [4_096, 8_192, 16_384] as const,
    'B',
    'Ring sizes evaluated as the first area-reduction lever if OI-1 shows the SRAM macro is too large.',
    FEAS(['REQ-PPA-002', 'REQ-PPA-008']),
  ),
} as const;

// ---------------------------------------------------------------------------
// Bus / DMA service assumptions
// ---------------------------------------------------------------------------

export const bus = {
  cyclesPerWordNominal: input(
    2,
    'cyc(clk_core)/word',
    'Wishbone B4 Classic single cycle to a 1-wait-state SRAM: STB asserted, ACK in the next cycle.',
    FEAS(['REQ-BUS-001', 'REQ-DMA-001']),
  ),
  cyclesPerWordSweep: input(
    [2, 3, 4, 5] as const,
    'cyc(clk_core)/word',
    'Sensitivity sweep over SRAM wait states (1..4 WS), because the selected macro is unknown (OI-1).',
    FEAS(['REQ-DMA-001', 'REQ-PPA-009']),
  ),
  slaveAckMaxCycles: input(
    4,
    'cyc(clk_core)',
    'Proposed normal-operation bound on any slave ACK latency (REQ-BUS-007). ' +
      'This is NOT the 64-cycle error timeout; a service budget cannot be built on an error threshold.',
    FEAS(['REQ-BUS-007', 'REQ-DMA-003']),
  ),
  busTimeoutCycles: input(
    64,
    'cyc(clk_core)',
    'Existing error backstop: a cycle unacknowledged for longer is terminated with ERR.',
    OAB(['REQ-BUS-003']),
  ),
  arbDecisionCycles: input(
    1,
    'cyc(clk_core)',
    'Arbiter grant decision.',
    FEAS(['REQ-DMA-003']),
  ),
  fifoPtrSyncCycles: input(
    3,
    'cyc(clk_core)',
    'Two-flop write-pointer synchronizer plus one cycle of occupancy comparison in clk_core.',
    FEAS(['REQ-VID-009', 'REQ-DMA-003']),
  ),
  dmaFsmCycles: input(
    2,
    'cyc(clk_core)',
    'DMA request-to-address-issue latency.',
    FEAS(['REQ-DMA-003']),
  ),
  jitterAllowanceCycles: input(
    50,
    'cyc(clk_core)',
    'Unmodelled service-jitter allowance carried on top of the enumerated latency terms. ' +
      'Exists so the budget survives effects this analysis has not foreseen.',
    FEAS(['REQ-DMA-004']),
  ),
  fifoRequestThresholdWords: input(
    4,
    'words',
    'FIFO occupancy at which the DMA raises a drain request. Set to 4 rather than the ' +
      'derived upper bound of 8 (see model.maxRequestThresholdWords) so that the ' +
      'occupancy acceptance limit is met with margin rather than exactly.',
    FEAS(['REQ-DMA-002']),
  ),
  fifoHighWarnWords: input(
    24,
    'words',
    'FIFO occupancy at which an informational near-full status bit is set (75 % of depth).',
    FEAS(['REQ-OBS-002']),
  ),
  dmaRunLimitWords: input(
    32,
    'words',
    'Maximum words moved in one uninterrupted granted run. Bounds M0 blocking.',
    FEAS(['REQ-DMA-005', 'REQ-BUS-008']),
  ),
  hostBudgetFraction: input(
    0.10,
    'fraction of clk_core bandwidth',
    'Bandwidth budget allotted to the CSU/host master (register polling plus ring read-out). ' +
      'A budget, not a measurement: it becomes a verification constraint on host-side scripts.',
    FEAS(['REQ-DMA-006']),
  ),
  videoDmaOccupancyLimit: input(
    0.25,
    'fraction of clk_core bandwidth',
    'Existing limit on video-DMA bus occupancy.',
    OAB(['REQ-BUF-005']),
  ),
  totalOccupancyLimit: input(
    0.40,
    'fraction of clk_core bandwidth',
    'Proposed limit on aggregate bus occupancy across all masters.',
    FEAS(['REQ-DMA-006']),
  ),
  fifoOccupancyLimit: input(
    0.50,
    'fraction of usable FIFO depth',
    'Proposed acceptance limit on worst-case measured FIFO high-water mark, so that the ' +
      'design is accepted only with 2x occupancy margin rather than merely "no overflow".',
    FEAS(['REQ-DMA-007', 'REQ-OBS-001']),
  ),
  minEgressHeadroomRatio: input(
    2.0,
    'ratio',
    'Proposed minimum ratio of DMA egress capability to worst-case peak ingress. ' +
      '"Greater than 1x" is a throughput statement, not an acceptable engineering margin; ' +
      'this limit is what makes several degradation cases fail their acceptance check.',
    FEAS(['REQ-DMA-001']),
  ),
} as const;

// ---------------------------------------------------------------------------
// Egress
// ---------------------------------------------------------------------------

export const egress = {
  spiBitsPerSec: input(
    12_500_000,
    'bit/s',
    'SPI master at clk_core/4 = 12.5 MHz, one bit per SCK.',
    OAB(['REQ-PER-003']),
  ),
  spiLinkUtilLimit: input(
    0.80,
    'fraction of SPI line rate',
    'Proposed acceptance limit on SPI link utilization, leaving headroom for framing overhead.',
    FEAS(['REQ-DMA-008']),
  ),
  simSinkMBps: input(
    19.6,
    'MBps',
    'Minimum drain rate the Profile C testbench memory sink must sustain.',
    OAB(['REQ-PPA-005']),
  ),
} as const;

// ---------------------------------------------------------------------------
// Operating profiles (from ADR-0001 §4.4)
// ---------------------------------------------------------------------------

export interface Profile {
  readonly id: string;
  readonly name: string;
  readonly hDec: number;
  readonly vDec: number;
  readonly fDec: number;
  readonly pclkHz: number;
  /** Consumer of the ring. */
  readonly consumer: string;
  /** Whether capture is bounded by SLICE_LIMIT rather than continuous. */
  readonly bounded: boolean;
  readonly realm: 'silicon' | 'simulation';
}

export const profiles: readonly Profile[] = [
  {
    id: 'A',
    name: 'Full-rate bounded slice',
    hDec: 1,
    vDec: 1,
    fDec: 1,
    pclkHz: clocks.pclkMaxHz.value,
    consumer: 'host read-out after capture (no concurrent egress)',
    bounded: true,
    realm: 'silicon',
  },
  {
    id: 'B',
    name: 'Continuous decimated streaming',
    hDec: 4,
    vDec: 4,
    fDec: 2,
    pclkHz: clocks.pclkNominalHz.value,
    consumer: 'SPI egress DMA',
    bounded: false,
    realm: 'silicon',
  },
  {
    id: "B'",
    name: 'Continuous decimated, stress',
    hDec: 4,
    vDec: 4,
    fDec: 1,
    pclkHz: clocks.pclkNominalHz.value,
    consumer: 'SPI egress DMA',
    bounded: false,
    realm: 'silicon',
  },
  {
    id: 'C',
    name: 'Continuous full-rate (simulation only)',
    hDec: 1,
    vDec: 1,
    fDec: 1,
    pclkHz: clocks.pclkMaxHz.value,
    consumer: 'testbench memory sink',
    bounded: false,
    realm: 'simulation',
  },
] as const;

// ---------------------------------------------------------------------------
// Preliminary clock-uncertainty budget (task 3)
// ---------------------------------------------------------------------------

export const timingBudget = {
  externalJitterNs: input(
    0.10,
    'ns',
    'Peak-to-peak period jitter assumed for an external crystal oscillator module. ' +
      'ASSUMPTION: no oscillator has been selected (OI-5).',
    FEAS(['REQ-PPA-008']),
  ),
  clockTreeSkewNs: input(
    0.25,
    'ns',
    'Post-CTS global skew allowance for a small single-corner design in an open flow.',
    FEAS(['REQ-PPA-008']),
  ),
  ocvMarginNs: input(
    0.15,
    'ns',
    'On-chip-variation / derate allowance where the open flow applies flat derates rather than AOCV.',
    FEAS(['REQ-PPA-008']),
  ),
  sdcUncertaintyNs: input(
    0.50,
    'ns',
    'Value to program as set_clock_uncertainty for clk_core. Must be >= the sum of the terms above.',
    FEAS(['REQ-PPA-008']),
  ),
  requiredSetupSlackNs: input(
    1.00,
    'ns',
    'Positive setup slack required at the slow signoff corner by REQ-PPA-001 (5 % of a 20 ns period).',
    OAB(['REQ-PPA-001']),
  ),
  sensorDataValidWindowNs: input(
    10.0,
    'ns',
    'Assumed sensor data-valid window around the sampling edge of vid_pclk. ' +
      'ASSUMPTION: no sensor part has been selected (OI-4).',
    FEAS(['REQ-PPA-008', 'REQ-VID-001']),
  ),
} as const;

// ---------------------------------------------------------------------------
// Area / power estimation inputs (task 3) — all UNVERIFIED placeholders
// ---------------------------------------------------------------------------

export const ppaEstimation = {
  logicKGE: input(
    44,
    'kGE',
    'Bottom-up standard-cell estimate subtotal from ARCH-PPA-001 §REQ-PPA-002. [EST], unverified.',
    OAB(['REQ-PPA-002']),
  ),
  logicKGELimit: input(
    70,
    'kGE',
    'Area threshold including ~1.6x uncertainty margin. [EST].',
    OAB(['REQ-PPA-002']),
  ),
  um2PerGE: input(
    5.0,
    'um^2/GE',
    'Assumed area per gate equivalent for a mature open node. [EST], unverified — replace with library data (OI-1).',
    OAB(['REQ-PPA-002']),
  ),
  mm2PerKiBSram: input(
    0.03,
    'mm^2/KiB',
    'PLACEHOLDER per-KiB SRAM macro area. Explicitly flagged as unverified in ARCH-PPA-001 (OI-1).',
    OAB(['REQ-PPA-002']),
  ),
  coreAreaLimitMm2: input(
    1.5,
    'mm^2',
    'Total core-area threshold (logic + macros + margin). [EST].',
    OAB(['REQ-PPA-002']),
  ),
  utilizationLimit: input(
    0.50,
    'fraction',
    'First-floorplan placement utilization limit, deliberately conservative for macro routability.',
    OAB(['REQ-PPA-007']),
  ),
  powerLimitMw: input(
    60,
    'mW',
    'Total estimated power budget at the nominal corner. [EST], an engineering budget not a derivation.',
    OAB(['REQ-PPA-004']),
  ),
} as const;
