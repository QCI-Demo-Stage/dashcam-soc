/**
 * Dashcam SOC — feasibility model (derivations).
 *
 * Every exported value here is DERIVED from `inputs.ts` by the formula recorded
 * alongside it. Nothing in this file is a magic number: if a literal appears, it
 * is a unit conversion (1e6, 1024, 100) or a stated rounding rule.
 *
 * Evidence class of everything produced by this module is [CALC]: reproducible
 * arithmetic over stated assumptions. It is NOT measurement. No figure here came
 * from synthesis, place-and-route, STA, power analysis, or silicon.
 */

import {
  buffers,
  bus,
  clocks,
  egress,
  geometry,
  ppaEstimation,
  profiles,
  timingBudget,
  type Profile,
} from './inputs.ts';

// ---------------------------------------------------------------------------
// Rounding rules (normative for this workbook)
// ---------------------------------------------------------------------------

/**
 * Rounding is directional so that rounding can never manufacture margin.
 *
 *   - `req(x)`  : a REQUIRED rate/capacity/latency the design must meet -> round UP.
 *   - `avail(x)`: an AVAILABLE capability, deadline, or margin -> round DOWN.
 *   - `util(x)` : a utilization percentage -> round UP.
 *   - byte counts and cycle counts are exact integers and are never rounded.
 *
 * Display precision: rates 2 dp, times 2 dp, percentages 1 dp.
 */
const DP_RATE = 2;
const DP_TIME = 2;
const DP_PCT = 1;

function ceilTo(x: number, dp: number): number {
  const f = 10 ** dp;
  return Math.ceil(x * f - 1e-9) / f;
}

function floorTo(x: number, dp: number): number {
  const f = 10 ** dp;
  return Math.floor(x * f + 1e-9) / f;
}

/** Round a required quantity conservatively upward. */
export const req = (x: number, dp: number = DP_RATE): number => ceilTo(x, dp);
/** Round an available capability / margin conservatively downward. */
export const avail = (x: number, dp: number = DP_RATE): number => floorTo(x, dp);
/** Round a utilization fraction to a percentage, conservatively upward. */
export const utilPct = (frac: number): number => ceilTo(frac * 100, DP_PCT);
/** Round a reserve/margin fraction to a percentage, conservatively downward. */
export const reservePct = (frac: number): number => floorTo(frac * 100, DP_PCT);

const BYTES_PER_MB = 1_000_000; // decimal MB/s for rates
const BYTES_PER_KIB = 1024; // binary KiB for storage
const S_PER_US = 1e6;
const S_PER_MS = 1e3;

const toMBps = (bytesPerSec: number): number => bytesPerSec / BYTES_PER_MB;
const toKiB = (bytes: number): number => bytes / BYTES_PER_KIB;
const toUs = (seconds: number): number => seconds * S_PER_US;
const toMs = (seconds: number): number => seconds * S_PER_MS;

// ---------------------------------------------------------------------------
// 1. Frame geometry and payload
// ---------------------------------------------------------------------------

const bpp = geometry.bytesPerPixel.value;
const widthPx = geometry.activeWidthPx.value;
const heightLines = geometry.activeHeightLines.value;

/** activeBytesPerLine = VID_WIDTH * BYTES_PER_PIXEL */
export const activeBytesPerLine = widthPx * bpp;

/** totalPclkPerLine = activeBytesPerLine + H_BLANK  (1 byte per clk_pix) */
export const totalPclkPerLine = activeBytesPerLine + geometry.hBlankPclk.value;

/** totalLinesPerFrame = VID_HEIGHT + V_BLANK */
export const totalLinesPerFrame = heightLines + geometry.vBlankLines.value;

/** pclkPerFrame = totalPclkPerLine * totalLinesPerFrame */
export const pclkPerFrame = totalPclkPerLine * totalLinesPerFrame;

/** activeFrameBytes = VID_WIDTH * VID_HEIGHT * BYTES_PER_PIXEL  (payload only) */
export const activeFrameBytes = widthPx * heightLines * bpp;

/** totalFrameBytesAtPinRate = pclkPerFrame * 1 B  (payload + blanking, never stored) */
export const totalFrameBytesAtPinRate = pclkPerFrame;

/** Fraction of the frame period that carries payload. */
export const payloadEfficiency = activeFrameBytes / totalFrameBytesAtPinRate;

export const hBlankOverhead = geometry.hBlankPclk.value / totalPclkPerLine;
export const vBlankOverhead = geometry.vBlankLines.value / totalLinesPerFrame;

/** wordsPerLine = activeBytesPerLine / BUS_WIDTH_BYTES */
export const wordsPerLine = activeBytesPerLine / buffers.busWidthBytes.value;

// ---------------------------------------------------------------------------
// 2. Rate arithmetic, parameterized by pixel clock
// ---------------------------------------------------------------------------

export interface RateSet {
  readonly pclkHz: number;
  /** linePeriodS = totalPclkPerLine / pclkHz */
  readonly linePeriodS: number;
  /** framePeriodS = pclkPerFrame / pclkHz */
  readonly framePeriodS: number;
  /** framesPerSec = pclkHz / pclkPerFrame */
  readonly framesPerSec: number;
  /** Peak pin-side byte rate during an active line = 1 B per clk_pix. */
  readonly peakPinBps: number;
  /** Frame-average payload rate = activeFrameBytes / framePeriodS. */
  readonly frameAvgBps: number;
  /** Line-average payload rate = activeBytesPerLine / linePeriodS. */
  readonly lineAvgBps: number;
}

export function rates(pclkHz: number): RateSet {
  const linePeriodS = totalPclkPerLine / pclkHz;
  const framePeriodS = pclkPerFrame / pclkHz;
  return {
    pclkHz,
    linePeriodS,
    framePeriodS,
    framesPerSec: pclkHz / pclkPerFrame,
    peakPinBps: pclkHz, // 1 byte per clk_pix
    frameAvgBps: activeFrameBytes / framePeriodS,
    lineAvgBps: activeBytesPerLine / linePeriodS,
  };
}

export const ratesNominal = rates(clocks.pclkNominalHz.value);
export const ratesWorst = rates(clocks.pclkMaxHz.value);

// ---------------------------------------------------------------------------
// 3. Buffer capacity and elasticity
// ---------------------------------------------------------------------------

export const fifoBytesNominal =
  buffers.fifoUsableWordsNominal.value * buffers.busWidthBytes.value;
export const fifoBytesWorst =
  buffers.fifoUsableWordsWorst.value * buffers.busWidthBytes.value;

export interface BufferElasticity {
  readonly label: string;
  readonly capacityBytes: number;
  /** Time to fill from empty with zero drain, at the given ingress rate. */
  readonly fillTimeS: number;
  /** Equivalent depth expressed in active raster lines. */
  readonly lines: number;
  /** Capacity as a fraction of one active frame. */
  readonly frameFraction: number;
}

export function elasticity(
  label: string,
  capacityBytes: number,
  ingressBps: number,
): BufferElasticity {
  return {
    label,
    capacityBytes,
    fillTimeS: capacityBytes / ingressBps,
    lines: capacityBytes / activeBytesPerLine,
    frameFraction: capacityBytes / activeFrameBytes,
  };
}

/** How many times over budget a full-frame buffering strategy would be. */
export const frameBufferOverBudget = {
  singleFrameVsTotalSram: activeFrameBytes / buffers.sramTotalBytes.value,
  doubleFrameVsTotalSram: (2 * activeFrameBytes) / buffers.sramTotalBytes.value,
};

/** SRAM allocation check: the three allocations must fit the fixed total. */
export const sramAllocation = {
  ringBytes: buffers.ringBytes.value,
  descriptorScratchBytes: buffers.sramDescriptorScratchBytes.value,
  reserveBytes: buffers.sramReserveBytes.value,
  totalAllocatedBytes:
    buffers.ringBytes.value +
    buffers.sramDescriptorScratchBytes.value +
    buffers.sramReserveBytes.value,
  budgetBytes: buffers.sramTotalBytes.value,
  get fits(): boolean {
    return this.totalAllocatedBytes <= this.budgetBytes;
  },
  get slackBytes(): number {
    return this.budgetBytes - this.totalAllocatedBytes;
  },
};

// ---------------------------------------------------------------------------
// 4. Per-profile ingress model
// ---------------------------------------------------------------------------

export interface ProfileModel {
  readonly profile: Profile;
  readonly rate: RateSet;
  readonly keptWidthPx: number;
  readonly keptHeightLines: number;
  readonly keptFramesPerSec: number;
  readonly keptFrameBytes: number;
  /**
   * Peak FIFO ingress = pclkHz / hDec.
   *
   * Vertical and frame decimation remove whole lines/frames and therefore do NOT
   * reduce the peak; only the pixel clock and horizontal decimation do. This is
   * the single most important structural result of the ingress model.
   */
  readonly peakFifoIngressBps: number;
  /** Sustained payload rate delivered to the ring, averaged over a frame period. */
  readonly sustainedBps: number;
  /** Line-average rate during a kept line (the binding sustained-service figure). */
  readonly keptLineAvgBps: number;
}

export function modelProfile(p: Profile): ProfileModel {
  const rate = rates(p.pclkHz);
  const keptWidthPx = Math.floor(widthPx / p.hDec);
  const keptHeightLines = Math.floor(heightLines / p.vDec);
  const keptFramesPerSec = rate.framesPerSec / p.fDec;
  const keptFrameBytes = keptWidthPx * keptHeightLines * bpp;
  return {
    profile: p,
    rate,
    keptWidthPx,
    keptHeightLines,
    keptFramesPerSec,
    keptFrameBytes,
    peakFifoIngressBps: p.pclkHz / p.hDec,
    sustainedBps: keptFrameBytes * keptFramesPerSec,
    keptLineAvgBps: (keptWidthPx * bpp) / rate.linePeriodS,
  };
}

export const profileModels: readonly ProfileModel[] = profiles.map(modelProfile);

// ---------------------------------------------------------------------------
// 5. DMA service model
// ---------------------------------------------------------------------------

/** Enumerated worst-case grant-latency terms, in clk_core cycles. */
export const grantLatencyTerms = [
  { term: 'FIFO write-pointer synchronization + occupancy compare', cycles: bus.fifoPtrSyncCycles.value },
  { term: 'DMA request-to-address-issue', cycles: bus.dmaFsmCycles.value },
  { term: 'Arbiter grant decision', cycles: bus.arbDecisionCycles.value },
  { term: 'In-flight M0 single cycle must complete (REQ-BUS-007 bound)', cycles: bus.slaveAckMaxCycles.value },
] as const;

export const grantLatencyCyclesModelled = grantLatencyTerms.reduce(
  (a, t) => a + t.cycles,
  0,
);

export const grantLatencyCyclesWithJitter =
  grantLatencyCyclesModelled + bus.jitterAllowanceCycles.value;

/**
 * Same latency chain but with the error-timeout value substituted for the
 * REQ-BUS-007 bound. This is the case that shows WHY REQ-BUS-007 is needed.
 */
export const grantLatencyCyclesIfTimeoutBound =
  grantLatencyCyclesModelled -
  bus.slaveAckMaxCycles.value +
  bus.busTimeoutCycles.value;

export interface DmaServiceModel {
  readonly label: string;
  readonly coreHz: number;
  readonly cyclesPerWord: number;
  /** Peak FIFO ingress rate used for the worst case. */
  readonly ingressBps: number;
  /** DMA egress capability = coreHz / cyclesPerWord * BUS_WIDTH_BYTES. */
  readonly egressBps: number;
  /** egressBps - ingressBps: net drain rate while the DMA holds the bus. */
  readonly netDrainBps: number;
  readonly egressHeadroomRatio: number;
  /** Grant latency in cycles and seconds. */
  readonly grantLatencyCycles: number;
  readonly grantLatencyS: number;
  /** Bytes accumulated in the FIFO during the grant latency. */
  readonly accumulatedBytes: number;
  /** Worst-case peak FIFO occupancy = threshold + accumulation. */
  readonly peakOccupancyBytes: number;
  readonly peakOccupancyFraction: number;
  /** Absolute starvation tolerance from empty = usable / ingress. */
  readonly starvationToleranceFromEmptyS: number;
  /** Additional starvation tolerance still available at the request threshold. */
  readonly starvationToleranceFromThresholdS: number;
  /** Video-DMA share of clk_core bus bandwidth over a full line period. */
  readonly videoDmaOccupancy: number;
  /** Maximum M0 blocking caused by one uninterrupted DMA run. */
  readonly m0BlockingS: number;
  readonly usableFifoBytes: number;
  /**
   * Video-DMA bus duty during an active line only (peak contention), as opposed
   * to `videoDmaOccupancy`, which averages over the whole line period including
   * horizontal blanking. Both are correct at different scopes; budgeting uses the
   * line average, contention analysis uses this.
   */
  readonly activeLineDuty: number;
  /** Functional: does the FIFO stay inside its usable depth at all? */
  readonly noOverrun: boolean;
  /** Acceptance: is the egress headroom at least the required minimum? */
  readonly withinHeadroomLimit: boolean;
  readonly withinOccupancyLimit: boolean;
  readonly withinFifoOccupancyLimit: boolean;
  /** All acceptance limits met (stricter than `noOverrun`). */
  readonly acceptable: boolean;
}

export interface DmaServiceOptions {
  readonly label: string;
  readonly coreHz?: number;
  readonly cyclesPerWord?: number;
  readonly pclkHz?: number;
  readonly hDec?: number;
  readonly grantLatencyCycles?: number;
  readonly usableFifoBytes?: number;
}

export function modelDmaService(o: DmaServiceOptions): DmaServiceModel {
  const coreHz = o.coreHz ?? clocks.coreTargetHz.value;
  const cyclesPerWord = o.cyclesPerWord ?? bus.cyclesPerWordNominal.value;
  const pclkHz = o.pclkHz ?? clocks.pclkMaxHz.value;
  const hDec = o.hDec ?? 1;
  const grantLatencyCycles = o.grantLatencyCycles ?? grantLatencyCyclesWithJitter;
  const usableFifoBytes = o.usableFifoBytes ?? fifoBytesWorst;

  const ingressBps = pclkHz / hDec;
  const egressBps = (coreHz / cyclesPerWord) * buffers.busWidthBytes.value;
  const netDrainBps = egressBps - ingressBps;

  const grantLatencyS = grantLatencyCycles / coreHz;
  const accumulatedBytes = ingressBps * grantLatencyS;
  const thresholdBytes =
    bus.fifoRequestThresholdWords.value * buffers.busWidthBytes.value;
  const peakOccupancyBytes = thresholdBytes + accumulatedBytes;

  // Bus occupancy over a whole line period: one line of payload must be moved
  // per line period regardless of how it is bursted.
  const linePeriodS = totalPclkPerLine / pclkHz;
  const keptWordsPerLine = wordsPerLine / hDec;
  const videoDmaOccupancy =
    (keptWordsPerLine * cyclesPerWord) / (linePeriodS * coreHz);

  const egressHeadroomRatio = egressBps / ingressBps;
  const peakOccupancyFraction = peakOccupancyBytes / usableFifoBytes;
  const noOverrun = peakOccupancyBytes < usableFifoBytes && netDrainBps > 0;
  const withinHeadroomLimit =
    egressHeadroomRatio >= bus.minEgressHeadroomRatio.value;
  const withinOccupancyLimit =
    videoDmaOccupancy <= bus.videoDmaOccupancyLimit.value;
  const withinFifoOccupancyLimit =
    peakOccupancyFraction <= bus.fifoOccupancyLimit.value;

  return {
    label: o.label,
    coreHz,
    cyclesPerWord,
    ingressBps,
    egressBps,
    netDrainBps,
    egressHeadroomRatio,
    grantLatencyCycles,
    grantLatencyS,
    accumulatedBytes,
    peakOccupancyBytes,
    peakOccupancyFraction,
    starvationToleranceFromEmptyS: usableFifoBytes / ingressBps,
    starvationToleranceFromThresholdS:
      (usableFifoBytes - thresholdBytes) / ingressBps,
    videoDmaOccupancy,
    m0BlockingS: (bus.dmaRunLimitWords.value * cyclesPerWord) / coreHz,
    usableFifoBytes,
    activeLineDuty: Math.min(1, ingressBps / egressBps),
    noOverrun,
    withinHeadroomLimit,
    withinOccupancyLimit,
    withinFifoOccupancyLimit,
    acceptable:
      noOverrun &&
      withinHeadroomLimit &&
      withinOccupancyLimit &&
      withinFifoOccupancyLimit,
  };
}

/**
 * Upper bound on the FIFO drain-request threshold imposed by the occupancy
 * acceptance limit:
 *
 *   4 * W + ingress * grantLatency <= fifoOccupancyLimit * usableBytes
 *
 * Solved for W and floored. Choosing the baseline threshold below this bound is
 * what converts "exactly at the limit" into "inside the limit with margin".
 */
export const maxRequestThresholdWords = Math.floor(
  (bus.fifoOccupancyLimit.value * fifoBytesWorst -
    clocks.pclkMaxHz.value *
      (grantLatencyCyclesWithJitter / clocks.coreTargetHz.value)) /
    buffers.busWidthBytes.value,
);

/** Reference worst case: timed-max pclk, no decimation, target core clock, 1-WS SRAM. */
export const dmaReference = modelDmaService({
  label: 'Reference worst case (25 MHz pclk, no decimation, 50 MHz core, 1 WS)',
});

/** Same, but counting only the enumerated latency terms (no jitter allowance). */
export const dmaNoJitter = modelDmaService({
  label: 'Enumerated latency only (jitter allowance removed)',
  grantLatencyCycles: grantLatencyCyclesModelled,
});

/** Minimum functional core clock, to test the ADR-0002 §6.4 claim. */
export const dmaMinCore = modelDmaService({
  label: 'clk_core at the 25 MHz minimum functional bound',
  coreHz: clocks.coreMinHz.value,
});

/** SRAM wait-state sensitivity (OI-1). */
export const dmaWaitStateSweep = bus.cyclesPerWordSweep.value.map((c) =>
  modelDmaService({
    label: `${c} cyc/word (${c - 1} SRAM wait state${c - 1 === 1 ? '' : 's'})`,
    cyclesPerWord: c,
  }),
);

/**
 * Degradation cases: what happens if one or both of the two requirements derived
 * by this analysis is absent.
 *
 *   REQ-BUS-007 — bounded slave ACK latency in normal operation.
 *   REQ-BUS-008 — arbiter grant retained across a multi-word DMA drain run.
 *
 * Without REQ-BUS-008 the DMA re-arbitrates per word, so every word pays the
 * arbitration and in-flight-slave cost. That is modelled as an inflated
 * cycles-per-word. Without REQ-BUS-007 the in-flight cost becomes the 64-cycle
 * error timeout instead of the 4-cycle service bound.
 */
const perWordCycles = (inFlightCycles: number): number =>
  bus.cyclesPerWordNominal.value + inFlightCycles + bus.arbDecisionCycles.value;

export const dmaNoGrantRetention = modelDmaService({
  label: 'No REQ-BUS-008: per-word re-arbitration, REQ-BUS-007 ACK bound held',
  cyclesPerWord: perWordCycles(bus.slaveAckMaxCycles.value),
});

export const dmaNoAckBound = modelDmaService({
  label: 'No REQ-BUS-007: grant retained, but a slave may stall to the error timeout',
  grantLatencyCycles: grantLatencyCyclesIfTimeoutBound,
});

export const dmaNeitherRequirement = modelDmaService({
  label: 'Neither requirement: per-word re-arbitration and timeout-length slave stalls',
  cyclesPerWord: perWordCycles(bus.busTimeoutCycles.value),
  grantLatencyCycles: grantLatencyCyclesIfTimeoutBound,
});

export const degradationCases = [
  dmaNoGrantRetention,
  dmaNoAckBound,
  dmaNeitherRequirement,
] as const;

/**
 * Lowest clk_core frequency at which every DMA acceptance limit is still met,
 * found by sweeping in 1 MHz steps. This converts the ADR-0002 "25 MHz minimum
 * functional" claim into a pair of distinct numbers: the frequency below which
 * the design stops *working*, and the frequency below which it stops being
 * *acceptable*.
 */
export const coreClockSweep = (() => {
  const results: {
    coreHz: number;
    model: DmaServiceModel;
    aggregateUtil: number;
    aggregateWithinLimit: boolean;
    acceptable: boolean;
  }[] = [];
  for (let mhz = 10; mhz <= 60; mhz += 1) {
    const coreHz = mhz * 1e6;
    const model = modelDmaService({ label: `${mhz} MHz`, coreHz });
    const budget = utilizationBudget(coreHz);
    results.push({
      coreHz,
      model,
      aggregateUtil: budget.total,
      aggregateWithinLimit: budget.withinLimit,
      acceptable: model.acceptable && budget.withinLimit,
    });
  }
  return results;
})();

export const minCoreHzFunctional =
  coreClockSweep.find((r) => r.model.noOverrun)?.coreHz ?? Number.NaN;

export const minCoreHzAcceptable =
  coreClockSweep.find((r) => r.acceptable)?.coreHz ?? Number.NaN;

export const coreClockFrequencyMargin =
  clocks.coreTargetHz.value / minCoreHzAcceptable - 1;

// ---------------------------------------------------------------------------
// 6. Aggregate bus-utilization budget
// ---------------------------------------------------------------------------

export interface BudgetLine {
  readonly contributor: string;
  readonly fraction: number;
  readonly basis: string;
}

export function utilizationBudget(
  coreHz: number,
  cyclesPerWord: number = bus.cyclesPerWordNominal.value,
): {
  readonly lines: readonly BudgetLine[];
  readonly total: number;
  readonly reserve: number;
  readonly withinLimit: boolean;
} {
  const worstCase = modelDmaService({ label: 'budget', coreHz, cyclesPerWord });
  // SPI egress DMA reads the ring at the Profile B sustained rate.
  const profileB = profileModels.find((m) => m.profile.id === 'B');
  if (profileB === undefined) {
    throw new Error('Profile B missing from the profile set');
  }
  const spiWordsPerSec = profileB.sustainedBps / buffers.busWidthBytes.value;
  const spiFraction = (spiWordsPerSec * cyclesPerWord) / coreHz;

  const lines: BudgetLine[] = [
    {
      contributor: 'Video DMA write to ring (M1)',
      fraction: worstCase.videoDmaOccupancy,
      basis: `One line of payload per line period at 25 MHz pclk, ${cyclesPerWord} cyc/word`,
    },
    {
      contributor: 'SPI egress DMA read from ring',
      fraction: spiFraction,
      basis: `Profile B sustained rate, ${cyclesPerWord} cyc/word`,
    },
    {
      contributor: 'CSU / host register and ring access (M0)',
      fraction: bus.hostBudgetFraction.value,
      basis: 'Allocated budget (REQ-DMA-006), not a measurement',
    },
  ];
  const total = lines.reduce((a, l) => a + l.fraction, 0);
  return {
    lines,
    total,
    reserve: 1 - total,
    withinLimit: total <= bus.totalOccupancyLimit.value,
  };
}

export const budgetAtTarget = utilizationBudget(clocks.coreTargetHz.value);
export const budgetAtMin = utilizationBudget(clocks.coreMinHz.value);

/**
 * Aggregate budget if the selected SRAM macro needs two wait states instead of
 * one. Quantifies escalation option 2 of the OI-8 finding.
 */
export const budgetAtTwoWaitStates = utilizationBudget(
  clocks.coreTargetHz.value,
  bus.cyclesPerWordNominal.value + 1,
);

// ---------------------------------------------------------------------------
// 7. Egress link utilization
// ---------------------------------------------------------------------------

export const spiLineRateBps = egress.spiBitsPerSec.value / 8;

export interface EgressCheck {
  readonly profileId: string;
  readonly sustainedBps: number;
  readonly utilization: number;
  readonly withinLimit: boolean;
  /** Time for the ring to fill if egress stops entirely, at this profile's rate. */
  readonly ringFillIfStalledS: number;
}

export const egressChecks: readonly EgressCheck[] = profileModels
  .filter((m) => m.profile.consumer === 'SPI egress DMA')
  .map((m) => ({
    profileId: m.profile.id,
    sustainedBps: m.sustainedBps,
    utilization: m.sustainedBps / spiLineRateBps,
    withinLimit: m.sustainedBps / spiLineRateBps <= egress.spiLinkUtilLimit.value,
    ringFillIfStalledS: buffers.ringBytes.value / m.sustainedBps,
  }));

// ---------------------------------------------------------------------------
// 8. Ring-size candidates (largest safe configuration)
// ---------------------------------------------------------------------------

export interface RingCandidate {
  readonly bytes: number;
  readonly kib: number;
  readonly isPowerOfTwo: boolean;
  readonly withinCap: boolean;
  readonly fitsAllocation: boolean;
  /** Elasticity at the worst-case peak ingress rate. */
  readonly elasticityAtPeakS: number;
  /** Elasticity at the Profile B sustained rate. */
  readonly elasticityAtProfileBS: number;
  readonly lines: number;
  readonly frameFraction: number;
  /** Placeholder macro area implied by this ring size. [EST], unverified. */
  readonly estMacroAreaMm2: number;
}

const profileBSustainedBps = (() => {
  const m = profileModels.find((x) => x.profile.id === 'B');
  if (m === undefined) throw new Error('Profile B missing');
  return m.sustainedBps;
})();

export const ringCandidates: readonly RingCandidate[] =
  buffers.ringCandidateBytes.value.map((bytes) => ({
    bytes,
    kib: toKiB(bytes),
    isPowerOfTwo: (bytes & (bytes - 1)) === 0,
    withinCap: bytes <= buffers.ringBytes.value,
    fitsAllocation:
      bytes +
        buffers.sramDescriptorScratchBytes.value +
        buffers.sramReserveBytes.value <=
      buffers.sramTotalBytes.value,
    elasticityAtPeakS: bytes / clocks.pclkMaxHz.value,
    elasticityAtProfileBS: bytes / profileBSustainedBps,
    lines: bytes / activeBytesPerLine,
    frameFraction: bytes / activeFrameBytes,
    estMacroAreaMm2: toKiB(bytes) * ppaEstimation.mm2PerKiBSram.value,
  }));

/** The largest ring size that satisfies every constraint. */
export const largestSafeRing = ringCandidates
  .filter((c) => c.isPowerOfTwo && c.withinCap && c.fitsAllocation)
  .reduce((a, b) => (b.bytes > a.bytes ? b : a));

// ---------------------------------------------------------------------------
// 9. Preliminary timing budget (task 3)
// ---------------------------------------------------------------------------

export interface ClockTarget {
  readonly name: string;
  readonly targetHz: number;
  readonly periodNs: number;
  readonly uncertaintyNs: number;
  readonly requiredSlackNs: number;
  /** Period left for datapath logic after uncertainty and required slack. */
  readonly logicBudgetNs: number;
  readonly overheadFraction: number;
}

const periodNs = (hz: number): number => 1e9 / hz;

export const uncertaintySumNs =
  timingBudget.externalJitterNs.value +
  timingBudget.clockTreeSkewNs.value +
  timingBudget.ocvMarginNs.value;

export const sdcUncertaintyCoversSum =
  timingBudget.sdcUncertaintyNs.value >= uncertaintySumNs;

function clockTarget(
  name: string,
  targetHz: number,
  uncertaintyNs: number,
  requiredSlackNs: number,
): ClockTarget {
  const p = periodNs(targetHz);
  const logicBudgetNs = p - uncertaintyNs - requiredSlackNs;
  return {
    name,
    targetHz,
    periodNs: p,
    uncertaintyNs,
    requiredSlackNs,
    logicBudgetNs,
    overheadFraction: (uncertaintyNs + requiredSlackNs) / p,
  };
}

export const clockTargets: readonly ClockTarget[] = [
  clockTarget(
    'clk_core',
    clocks.coreTargetHz.value,
    timingBudget.sdcUncertaintyNs.value,
    timingBudget.requiredSetupSlackNs.value,
  ),
  clockTarget(
    'clk_pix',
    clocks.pclkMaxHz.value,
    timingBudget.sdcUncertaintyNs.value,
    timingBudget.requiredSetupSlackNs.value,
  ),
  clockTarget('clk_aon', clocks.aonHz.value, timingBudget.sdcUncertaintyNs.value, 0),
];

/** Input-timing check for the source-synchronous video port. */
export const videoPortTiming = (() => {
  const p = periodNs(clocks.pclkMaxHz.value);
  const validWindow = timingBudget.sensorDataValidWindowNs.value;
  // Budget available for input setup+hold on chip = valid window minus board skew
  // allowance. Board skew is folded into the uncertainty figure.
  const onChipBudgetNs = validWindow - timingBudget.sdcUncertaintyNs.value;
  return {
    periodNs: p,
    validWindowNs: validWindow,
    validWindowFractionOfPeriod: validWindow / p,
    onChipBudgetNs,
    feasible: onChipBudgetNs > 0,
  };
})();

// ---------------------------------------------------------------------------
// 10. Preliminary area / power arithmetic (task 3) — all [EST], unverified
// ---------------------------------------------------------------------------

export const areaEstimate = (() => {
  const KGE = 1000;
  const UM2_PER_MM2 = 1e6;
  const logicMm2 =
    (ppaEstimation.logicKGE.value * KGE * ppaEstimation.um2PerGE.value) /
    UM2_PER_MM2;
  const logicLimitMm2 =
    (ppaEstimation.logicKGELimit.value * KGE * ppaEstimation.um2PerGE.value) /
    UM2_PER_MM2;
  const sramMm2 =
    toKiB(buffers.sramTotalBytes.value) * ppaEstimation.mm2PerKiBSram.value;
  const totalMm2 = logicLimitMm2 + sramMm2;
  return {
    logicMm2,
    logicLimitMm2,
    sramMm2,
    totalMm2,
    coreLimitMm2: ppaEstimation.coreAreaLimitMm2.value,
    marginMm2: ppaEstimation.coreAreaLimitMm2.value - totalMm2,
    withinLimit: totalMm2 <= ppaEstimation.coreAreaLimitMm2.value,
    /** Die area implied by the utilization limit. */
    impliedDieMm2: totalMm2 / ppaEstimation.utilizationLimit.value,
    sramShareOfTotal: sramMm2 / totalMm2,
  };
})();

// ---------------------------------------------------------------------------
// 11. Exported formatting helpers for report generation
// ---------------------------------------------------------------------------

export const fmt = {
  MBps: (
    bytesPerSec: number,
    dir: 'req' | 'avail' = 'avail',
    dp: number = DP_RATE,
  ): string => `${(dir === 'req' ? req : avail)(toMBps(bytesPerSec), dp).toFixed(dp)}`,
  us: (seconds: number, dir: 'req' | 'avail' = 'avail'): string =>
    `${(dir === 'req' ? req : avail)(toUs(seconds), DP_TIME).toFixed(DP_TIME)}`,
  ms: (seconds: number): string => `${avail(toMs(seconds), DP_TIME).toFixed(DP_TIME)}`,
  pct: (fraction: number): string => `${utilPct(fraction).toFixed(DP_PCT)}`,
  reservePct: (fraction: number): string => `${reservePct(fraction).toFixed(DP_PCT)}`,
  kib: (bytes: number): string => {
    const k = toKiB(bytes);
    return Number.isInteger(k) ? `${k}` : k.toFixed(2);
  },
  num: (x: number, dp: number): string => x.toFixed(dp),
  int: (x: number): string => x.toLocaleString('en-US'),
  bool: (b: boolean): string => (b ? 'PASS' : 'FAIL'),
};

export { toKiB, toMBps, toMs, toUs };
