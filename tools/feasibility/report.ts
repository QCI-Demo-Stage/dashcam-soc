/**
 * Dashcam SOC — feasibility workbook report generator.
 *
 * Regenerates every [CALC] table used by the feasibility record and writes:
 *   docs/feasibility/generated/calc-tables.md     — all derived tables, Markdown
 *   docs/feasibility/generated/bandwidth-buffer.csv
 *   docs/feasibility/generated/dma-service.csv
 *   docs/feasibility/generated/ppa-handoff.csv
 *
 * It also evaluates the feasibility pass/fail criteria as assertions and exits
 * non-zero if any of them fails, so the analysis cannot silently rot.
 *
 * Run:  node --experimental-strip-types tools/feasibility/report.ts
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buffers,
  bus,
  clocks,
  egress,
  geometry,
  ppaEstimation,
  timingBudget,
} from './inputs.ts';
import * as m from './model.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const OUT_DIR = join(REPO, 'docs', 'feasibility', 'generated');

const f = m.fmt;

// ---------------------------------------------------------------------------
// Markdown helpers
// ---------------------------------------------------------------------------

const out: string[] = [];
const w = (s = ''): void => void out.push(s);

function table(headers: readonly string[], rows: readonly (readonly string[])[]): void {
  w(`| ${headers.join(' | ')} |`);
  w(`| ${headers.map(() => '---').join(' | ')} |`);
  for (const r of rows) w(`| ${r.join(' | ')} |`);
  w();
}

// ---------------------------------------------------------------------------
// CSV helpers
// ---------------------------------------------------------------------------

function csv(rows: readonly (readonly (string | number)[])[]): string {
  const esc = (v: string | number): string => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  return `${rows.map((r) => r.map(esc).join(',')).join('\n')}\n`;
}

// ---------------------------------------------------------------------------
// Pass/fail criteria
// ---------------------------------------------------------------------------

interface Criterion {
  readonly id: string;
  readonly statement: string;
  readonly observed: string;
  readonly limit: string;
  readonly pass: boolean;
}

const criteria: Criterion[] = [];
function check(
  id: string,
  statement: string,
  observed: string,
  limit: string,
  pass: boolean,
): void {
  criteria.push({ id, statement, observed, limit, pass });
}

// ===========================================================================
// Report
// ===========================================================================

w('<!-- GENERATED FILE — do not edit by hand.');
w('     Regenerate with: node --experimental-strip-types tools/feasibility/report.ts');
w('     Source of truth: tools/feasibility/inputs.ts + tools/feasibility/model.ts -->');
w();
w('# Feasibility calculation workbook — generated tables');
w();
w('Every figure below is `[CALC]`: reproducible arithmetic over the inputs recorded');
w('in `tools/feasibility/inputs.ts`. **No figure here is a measurement.** Nothing was');
w('obtained from synthesis, place-and-route, STA, power analysis, or silicon.');
w();

// --- 1. Geometry / payload --------------------------------------------------

w('## 1. Frame geometry and payload');
w();
table(
  ['Quantity', 'Formula', 'Value', 'Unit'],
  [
    ['Bytes per pixel', 'input', String(geometry.bytesPerPixel.value), 'B/px'],
    ['Active pixels per line', 'input `VID_WIDTH`', f.int(geometry.activeWidthPx.value), 'px'],
    ['Active lines per frame', 'input `VID_HEIGHT`', f.int(geometry.activeHeightLines.value), 'lines'],
    ['Active bytes per line', '`VID_WIDTH x bpp`', f.int(m.activeBytesPerLine), 'B'],
    ['Words per line', '`activeBytesPerLine / 4`', f.int(m.wordsPerLine), 'words'],
    ['Total clk_pix per line', '`activeBytesPerLine + hBlank`', f.int(m.totalPclkPerLine), 'cyc'],
    ['Total lines per frame', '`VID_HEIGHT + vBlank`', f.int(m.totalLinesPerFrame), 'lines'],
    ['Total clk_pix per frame', '`perLine x perFrame`', f.int(m.pclkPerFrame), 'cyc'],
    ['**Active frame bytes (payload)**', '`W x H x bpp`', `**${f.int(m.activeFrameBytes)}**`, `B (= ${f.kib(m.activeFrameBytes)} KiB)`],
    ['Total frame bytes at pin rate', '`clk_pix per frame x 1 B`', f.int(m.totalFrameBytesAtPinRate), `B (= ${f.kib(m.totalFrameBytesAtPinRate)} KiB)`],
    ['Horizontal blanking overhead', '`hBlank / totalPerLine`', `${f.pct(m.hBlankOverhead)} %`, '—'],
    ['Vertical blanking overhead', '`vBlank / totalLines`', `${f.pct(m.vBlankOverhead)} %`, '—'],
    ['**Payload efficiency**', '`activeFrameBytes / totalFrameBytes`', `**${f.pct(m.payloadEfficiency)} %**`, '—'],
    ['Qualification overhead', '`1 - payloadEfficiency`', `${f.pct(1 - m.payloadEfficiency)} %`, '—'],
  ],
);

// --- 2. Rates ---------------------------------------------------------------

w('## 2. Ingress rate at nominal and worst-case pixel clock');
w();
table(
  ['Quantity', 'Formula', `Nominal (${clocks.pclkNominalHz.value / 1e6} MHz)`, `Worst case (${clocks.pclkMaxHz.value / 1e6} MHz)`, 'Unit'],
  [
    ['Line period', '`totalPclkPerLine / pclk`', f.us(m.ratesNominal.linePeriodS), f.us(m.ratesWorst.linePeriodS), 'us'],
    ['Frame period', '`pclkPerFrame / pclk`', f.ms(m.ratesNominal.framePeriodS), f.ms(m.ratesWorst.framePeriodS), 'ms'],
    ['Frame rate', '`pclk / pclkPerFrame`', f.num(m.ratesNominal.framesPerSec, 2), f.num(m.ratesWorst.framesPerSec, 2), 'fps'],
    ['**Peak pin ingress**', '`pclk x 1 B` (active line)', `**${f.MBps(m.ratesNominal.peakPinBps, 'req')}**`, `**${f.MBps(m.ratesWorst.peakPinBps, 'req')}**`, 'MB/s'],
    ['Frame-average payload rate', '`activeFrameBytes / framePeriod`', f.MBps(m.ratesNominal.frameAvgBps, 'req'), f.MBps(m.ratesWorst.frameAvgBps, 'req'), 'MB/s'],
    ['**Line-average payload rate**', '`activeBytesPerLine / linePeriod`', `**${f.MBps(m.ratesNominal.lineAvgBps, 'req')}**`, `**${f.MBps(m.ratesWorst.lineAvgBps, 'req')}**`, 'MB/s'],
  ],
);
w('The **line-average** figure is the binding sustained-service requirement: a full');
w("line's payload must be moved within one line period, and vertical blanking cannot");
w('be borrowed to help. The frame-average figure understates the requirement and must');
w('not be used for DMA sizing.');
w();

// --- 3. Buffers -------------------------------------------------------------

w('## 3. Buffer capacity and elasticity');
w();
const elasticityRows = [
  m.elasticity('Async CDC FIFO, nominal usable depth', m.fifoBytesNominal, m.ratesWorst.peakPinBps),
  m.elasticity('Async CDC FIFO, worst-case usable depth', m.fifoBytesWorst, m.ratesWorst.peakPinBps),
  m.elasticity('SRAM ring buffer, at peak ingress', buffers.ringBytes.value, m.ratesWorst.peakPinBps),
  m.elasticity('SRAM ring buffer, at worst-case frame-average ingress', buffers.ringBytes.value, m.ratesWorst.frameAvgBps),
];
table(
  ['Buffer', 'Capacity (B)', 'Capacity (KiB)', 'Fill time from empty with zero drain (us)', 'Depth (active lines)', 'Fraction of one frame'],
  elasticityRows.map((e) => [
    e.label,
    f.int(e.capacityBytes),
    f.kib(e.capacityBytes),
    f.us(e.fillTimeS),
    f.num(e.lines, 3),
    `${f.pct(e.frameFraction)} %`,
  ]),
);
w('**No whole frame is ever resident.** The deepest buffer holds');
w(`${f.num(elasticityRows[2]!.lines, 1)} active lines, i.e. ${f.pct(elasticityRows[2]!.frameFraction)} % of one frame.`);
w();
w('The two ring rows bracket the real behaviour: a consumer that stalls during an');
w('active line sees the peak figure, while a consumer that stalls for longer than a');
w('line sees the frame-average figure, because blanking intervals contribute no');
w('payload. The peak figure is the one used for every deadline in this record.');
w();
w('### 3.1 Why frame buffering was not an option');
w();
table(
  ['Strategy', 'On-chip demand', 'Ratio to the 32 KiB SRAM budget'],
  [
    ['Single full frame', `${f.kib(m.activeFrameBytes)} KiB`, `${f.num(m.frameBufferOverBudget.singleFrameVsTotalSram, 2)}x`],
    ['Double-buffered frames', `${f.kib(2 * m.activeFrameBytes)} KiB`, `${f.num(m.frameBufferOverBudget.doubleFrameVsTotalSram, 2)}x`],
    ['Selected ring buffer', `${f.kib(buffers.ringBytes.value)} KiB`, `${f.num(buffers.ringBytes.value / buffers.sramTotalBytes.value, 2)}x`],
  ],
);

w('### 3.2 SRAM allocation against the fixed budget');
w();
table(
  ['Allocation', 'Bytes', 'KiB'],
  [
    ['Video ring', f.int(m.sramAllocation.ringBytes), f.kib(m.sramAllocation.ringBytes)],
    ['Descriptor / scratch', f.int(m.sramAllocation.descriptorScratchBytes), f.kib(m.sramAllocation.descriptorScratchBytes)],
    ['Reserve (unallocated)', f.int(m.sramAllocation.reserveBytes), f.kib(m.sramAllocation.reserveBytes)],
    ['**Total allocated**', `**${f.int(m.sramAllocation.totalAllocatedBytes)}**`, `**${f.kib(m.sramAllocation.totalAllocatedBytes)}**`],
    ['Budget (fixed)', f.int(m.sramAllocation.budgetBytes), f.kib(m.sramAllocation.budgetBytes)],
    ['Slack', f.int(m.sramAllocation.slackBytes), f.kib(m.sramAllocation.slackBytes)],
  ],
);

// --- 4. Ring candidates -----------------------------------------------------

w('## 4. Ring-size candidates and the largest safe configuration');
w();
table(
  ['Ring size', 'Power of two', 'Within 16 KiB cap', 'Fits 32 KiB allocation', 'Elasticity at 25 MB/s peak (us)', 'Elasticity at Profile B rate (ms)', 'Depth (lines)', 'Implied macro area [EST] (mm2)'],
  m.ringCandidates.map((c) => [
    `${f.kib(c.bytes)} KiB`,
    f.bool(c.isPowerOfTwo),
    f.bool(c.withinCap),
    f.bool(c.fitsAllocation),
    f.us(c.elasticityAtPeakS),
    f.ms(c.elasticityAtProfileBS),
    f.num(c.lines, 1),
    f.num(c.estMacroAreaMm2, 3),
  ]),
);
w(`**Largest safe configuration: ${f.kib(m.largestSafeRing.bytes)} KiB.** It is the largest`);
w('power-of-two size that is within the 16 KiB cap and still leaves the 8 KiB');
w('descriptor/scratch allocation and the 8 KiB reserve intact inside the fixed 32 KiB');
w('budget. Exceeding it would consume the reserve and requires change control.');
w();

// --- 5. Profiles ------------------------------------------------------------

w('## 5. Per-profile ingress and egress model');
w();
table(
  ['Profile', 'Realm', 'Decimation H/V/F', 'pclk (MHz)', 'Kept geometry', 'Kept frame rate (fps)', 'Peak FIFO ingress (MB/s)', 'Sustained payload (MB/s)'],
  m.profileModels.map((p) => [
    `**${p.profile.id}** — ${p.profile.name}`,
    p.profile.realm,
    `${p.profile.hDec}/${p.profile.vDec}/${p.profile.fDec}`,
    f.num(p.profile.pclkHz / 1e6, 0),
    `${p.keptWidthPx} x ${p.keptHeightLines}`,
    f.num(p.keptFramesPerSec, 2),
    f.MBps(p.peakFifoIngressBps, 'req'),
    f.MBps(p.sustainedBps, 'req', 3),
  ]),
);
w('**Structural result:** peak FIFO ingress equals `vid_pclk / hDec`. Vertical and');
w('frame decimation discard whole lines and whole frames and therefore reduce the');
w('*sustained* rate only — they do **not** reduce the peak. Only a lower pixel clock');
w('or horizontal decimation reduces the peak, and the peak is what sizes the FIFO and');
w('sets the DMA service deadline.');
w();

w('### 5.1 SPI egress link utilization');
w();
w(`SPI line rate = ${egress.spiBitsPerSec.value / 1e6} Mb/s = ${f.MBps(m.spiLineRateBps)} MB/s.`);
w();
table(
  ['Profile', 'Sustained payload (MB/s)', 'SPI link utilization', `Within ${f.pct(egress.spiLinkUtilLimit.value)} % limit`, 'Ring fill time if egress stalls (ms)'],
  m.egressChecks.map((e) => [
    e.profileId,
    f.MBps(e.sustainedBps, 'req', 3),
    `${f.pct(e.utilization)} %`,
    f.bool(e.withinLimit),
    f.ms(e.ringFillIfStalledS),
  ]),
);
w('Profile C requires a sink draining at least');
w(`${f.MBps(egress.simSinkMBps.value * 1e6, 'req')} MB/s, which exists only in simulation. No`);
w('silicon egress path reaches the full-rate payload figure, so continuous full-rate');
w('capture in silicon is **not claimed** (REQ-BUF-006).');
w();

// --- 6. DMA service --------------------------------------------------------

w('## 6. DMA service budget');
w();
w('### 6.1 Worst-case grant-latency chain');
w();
table(
  ['Latency term', 'Cycles (clk_core)'],
  [
    ...m.grantLatencyTerms.map((t) => [t.term, String(t.cycles)]),
    ['**Subtotal — enumerated terms**', `**${m.grantLatencyCyclesModelled}**`],
    ['Unmodelled service-jitter allowance', String(bus.jitterAllowanceCycles.value)],
    ['**Total — budgeted grant latency**', `**${m.grantLatencyCyclesWithJitter}**`],
  ],
);
w(`At ${clocks.coreTargetHz.value / 1e6} MHz the budgeted grant latency is`);
w(`${f.us(m.dmaReference.grantLatencyS)} us.`);
w();

w('### 6.2 Service cases');
w();
w('`No overrun` is a **functional** result: the FIFO never overflows. `Acceptable` is');
w('the stricter **acceptance** result: the case additionally meets the egress-headroom,');
w('bus-occupancy, and FIFO-occupancy limits. The distinction matters, because several');
w('cases below work but are not acceptable.');
w();
const serviceCases = [m.dmaNoJitter, m.dmaReference, m.dmaMinCore];
table(
  ['Case', 'Ingress (MB/s)', 'DMA egress capability (MB/s)', 'Egress headroom', 'Grant latency (us)', 'Peak FIFO occupancy (B)', 'Peak occupancy (% of usable)', 'No overrun', 'Acceptable'],
  serviceCases.map((d) => [
    d.label,
    f.MBps(d.ingressBps, 'req'),
    f.MBps(d.egressBps),
    `${f.num(d.egressHeadroomRatio, 2)}x`,
    f.us(d.grantLatencyS, 'req'),
    f.num(d.peakOccupancyBytes, 1),
    `${f.pct(d.peakOccupancyFraction)} %`,
    f.bool(d.noOverrun),
    f.bool(d.acceptable),
  ]),
);
w(`The drain-request threshold is bounded above by the occupancy acceptance limit at`);
w(`**${m.maxRequestThresholdWords} words**; the baseline uses`);
w(`${bus.fifoRequestThresholdWords.value} words so the limit is met with margin rather`);
w('than exactly.');
w();
w('During an active line the video DMA occupies');
w(`${f.pct(m.dmaReference.activeLineDuty)} % of the bus (peak contention), against`);
w(`${f.pct(m.dmaReference.videoDmaOccupancy)} % averaged over the whole line period`);
w('including horizontal blanking (the figure used for bandwidth budgeting).');
w();

w('### 6.3 Starvation tolerance and blocking');
w();
table(
  ['Quantity', 'Formula', 'Value', 'Unit'],
  [
    ['Usable FIFO capacity (worst case)', '`31 words x 4 B`', f.int(m.fifoBytesWorst), 'B'],
    ['Starvation tolerance from empty', '`usableBytes / peakIngress`', f.us(m.dmaReference.starvationToleranceFromEmptyS), 'us'],
    ['Starvation tolerance from request threshold', '`(usableBytes - thresholdBytes) / peakIngress`', f.us(m.dmaReference.starvationToleranceFromThresholdS), 'us'],
    ['Budgeted grant latency', '`grantLatencyCycles / clk_core`', f.us(m.dmaReference.grantLatencyS, 'req'), 'us'],
    ['**Deadline margin**', '`toleranceFromThreshold - grantLatency`', `**${f.us(m.dmaReference.starvationToleranceFromThresholdS - m.dmaReference.grantLatencyS)}**`, 'us'],
    ['Net drain rate while granted', '`egress - ingress`', f.MBps(m.dmaReference.netDrainBps), 'MB/s'],
    ['Max M0 blocking by one DMA run', '`runLimitWords x cyclesPerWord / clk_core`', f.us(m.dmaReference.m0BlockingS, 'req'), 'us'],
  ],
);

w('### 6.4 Degradation cases — why REQ-BUS-007 and REQ-BUS-008 are needed');
w();
w('Each row removes one or both of the two requirements this analysis derives, and');
w('shows the consequence. This is the evidence that the requirements are load-bearing');
w('rather than stylistic.');
w();
table(
  ['Case', 'Cyc/word', 'Egress (MB/s)', 'Headroom', 'Peak FIFO occupancy', 'Bus occupancy', 'Within grant-latency budget', 'No overrun', 'Acceptable'],
  m.degradationCases.map((d) => [
    d.label,
    String(d.cyclesPerWord),
    f.MBps(d.egressBps),
    `${f.num(d.egressHeadroomRatio, 2)}x`,
    `${f.pct(d.peakOccupancyFraction)} %`,
    `${f.pct(d.videoDmaOccupancy)} %`,
    f.bool(d.grantLatencyCycles <= m.grantLatencyCyclesWithJitter),
    f.bool(d.noOverrun),
    f.bool(d.acceptable),
  ]),
);
w('Reading of these results:');
w();
w('- **Without grant retention (REQ-BUS-008)** the design still moves enough bytes,');
w(`  but headroom collapses from ${f.num(m.dmaReference.egressHeadroomRatio, 2)}x to`);
w(`  ${f.num(m.dmaNoGrantRetention.egressHeadroomRatio, 2)}x and bus occupancy rises to`);
w(`  ${f.pct(m.dmaNoGrantRetention.videoDmaOccupancy)} %. It is not a throughput failure;`);
w('  it is an unacceptable-margin failure. Stating it as a throughput failure would be');
w('  wrong.');
w('- **Without the ACK bound (REQ-BUS-007)** a single slave stall of');
w(`  ${bus.busTimeoutCycles.value} cycles pushes grant latency to`);
w(`  ${m.grantLatencyCyclesIfTimeoutBound} cycles, which exceeds the`);
w(`  ${m.grantLatencyCyclesWithJitter}-cycle budgeted latency. The FIFO does not overflow`);
w('  on one such event, but the entire jitter allowance is consumed, so any second');
w('  unmodelled delay does overflow.');
w('- **Without both**, egress falls to');
w(`  ${f.MBps(m.dmaNeitherRequirement.egressBps)} MB/s against a`);
w(`  ${f.MBps(m.dmaNeitherRequirement.ingressBps, 'req')} MB/s requirement — a hard,`);
w('  unrecoverable throughput failure.');
w();
w('### 6.5 Minimum core clock: functional versus acceptable');
w();
table(
  ['Quantity', 'Value'],
  [
    ['Lowest `clk_core` with no FIFO overrun (functional floor)', `${f.num(m.minCoreHzFunctional / 1e6, 0)} MHz`],
    ['Lowest `clk_core` meeting every acceptance limit', `${f.num(m.minCoreHzAcceptable / 1e6, 0)} MHz`],
    ['Selected target', `${clocks.coreTargetHz.value / 1e6} MHz`],
    ['Frequency margin of the target over the acceptable floor', `${f.pct(m.coreClockFrequencyMargin)} %`],
    ['ADR-0002 "minimum functional" claim', `${clocks.coreMinHz.value / 1e6} MHz`],
  ],
);
w('The functional floor is set by the jitter allowance rather than by raw throughput:');
w(`at ${f.num(m.minCoreHzFunctional / 1e6, 0)} MHz the DMA still has`);
w(`${f.num(m.coreClockSweep.find((r) => r.coreHz === m.minCoreHzFunctional)!.model.egressHeadroomRatio, 2)}x`);
w('raw egress headroom, but the FIFO is almost exactly full at the end of a fully');
w('budgeted grant latency.');
w();
w('**Finding.** The ADR-0002 claim that 25 MHz is the minimum functional core clock is');
w(`confirmed — the functional floor is ${f.num(m.minCoreHzFunctional / 1e6, 0)} MHz — but`);
w('25 MHz does **not** meet the acceptance limits proposed here. The acceptance floor is');
w(`${f.num(m.minCoreHzAcceptable / 1e6, 0)} MHz. 25 MHz must therefore be documented as a`);
w('degraded fallback with stated consequences, not as an equally valid operating point.');
w();

w('### 6.6 SRAM wait-state sensitivity (open item OI-1)');
w();
table(
  ['SRAM access cost', 'DMA egress capability (MB/s)', 'Egress headroom', 'Video-DMA bus occupancy', `Within ${f.pct(bus.videoDmaOccupancyLimit.value)} % limit`, 'No overrun'],
  m.dmaWaitStateSweep.map((d) => [
    d.label,
    f.MBps(d.egressBps),
    `${f.num(d.egressHeadroomRatio, 2)}x`,
    `${f.pct(d.videoDmaOccupancy)} %`,
    f.bool(d.withinOccupancyLimit),
    f.bool(d.noOverrun),
  ]),
);

w('Aggregate bus utilization if the macro needs two wait states, at the target core');
w(`clock: **${f.pct(m.budgetAtTwoWaitStates.total)} %** against the`);
w(`${f.pct(bus.totalOccupancyLimit.value)} % limit — ${f.bool(m.budgetAtTwoWaitStates.withinLimit)}.`);
w();

// --- 7. Bus utilization budget ---------------------------------------------

w('## 7. Aggregate bus-utilization budget');
w();
for (const [label, b] of [
  [`clk_core = ${clocks.coreTargetHz.value / 1e6} MHz (target)`, m.budgetAtTarget],
  [`clk_core = ${clocks.coreMinHz.value / 1e6} MHz (minimum functional)`, m.budgetAtMin],
] as const) {
  w(`### ${label}`);
  w();
  table(
    ['Contributor', 'Share of clk_core bandwidth', 'Basis'],
    [
      ...b.lines.map((l) => [l.contributor, `${f.pct(l.fraction)} %`, l.basis]),
      ['**Total**', `**${f.pct(b.total)} %**`, `Limit ${f.pct(bus.totalOccupancyLimit.value)} % — ${f.bool(b.withinLimit)}`],
      ['Reserve', `${f.reservePct(b.reserve)} %`, 'Unallocated'],
    ],
  );
}

// --- 8. Timing budget ------------------------------------------------------

w('## 8. Preliminary timing and clock-uncertainty budget');
w();
table(
  ['Uncertainty term', 'Value (ns)', 'Evidence'],
  [
    ['External oscillator period jitter', f.num(timingBudget.externalJitterNs.value, 2), '[EST] — no oscillator selected (OI-5)'],
    ['Post-CTS clock-tree skew allowance', f.num(timingBudget.clockTreeSkewNs.value, 2), '[EST]'],
    ['On-chip variation / derate allowance', f.num(timingBudget.ocvMarginNs.value, 2), '[EST]'],
    ['**Sum of terms**', `**${f.num(m.uncertaintySumNs, 2)}**`, '[CALC]'],
    ['`set_clock_uncertainty` to program', f.num(timingBudget.sdcUncertaintyNs.value, 2), `Decision — covers the sum: ${f.bool(m.sdcUncertaintyCoversSum)}`],
  ],
);
table(
  ['Clock', 'Target', 'Period (ns)', 'Uncertainty (ns)', 'Required slack (ns)', 'Budget left for logic (ns)', 'Overhead'],
  m.clockTargets.map((c) => [
    `\`${c.name}\``,
    c.targetHz >= 1e6 ? `${c.targetHz / 1e6} MHz` : `${c.targetHz / 1e3} kHz`,
    f.num(c.periodNs, 2),
    f.num(c.uncertaintyNs, 2),
    f.num(c.requiredSlackNs, 2),
    f.num(c.logicBudgetNs, 2),
    `${f.pct(c.overheadFraction)} %`,
  ]),
);
w('### 8.1 Source-synchronous video port input timing');
w();
table(
  ['Quantity', 'Value', 'Unit'],
  [
    ['`vid_pclk` period at the timed maximum', f.num(m.videoPortTiming.periodNs, 2), 'ns'],
    ['Assumed sensor data-valid window [EST]', f.num(m.videoPortTiming.validWindowNs, 2), 'ns'],
    ['Valid window as a fraction of the period', `${f.pct(m.videoPortTiming.validWindowFractionOfPeriod)}`, '%'],
    ['On-chip setup+hold budget after uncertainty', f.num(m.videoPortTiming.onChipBudgetNs, 2), 'ns'],
    ['Feasible', f.bool(m.videoPortTiming.feasible), '—'],
  ],
);

// --- 9. Area ---------------------------------------------------------------

w('## 9. Preliminary area arithmetic — all [EST], unverified');
w();
table(
  ['Quantity', 'Formula', 'Value (mm2)', 'Evidence'],
  [
    ['Logic area at the bottom-up subtotal', `${ppaEstimation.logicKGE.value} kGE x ${ppaEstimation.um2PerGE.value} um2/GE`, f.num(m.areaEstimate.logicMm2, 3), '[EST]'],
    ['Logic area at the threshold', `${ppaEstimation.logicKGELimit.value} kGE x ${ppaEstimation.um2PerGE.value} um2/GE`, f.num(m.areaEstimate.logicLimitMm2, 3), '[EST]'],
    ['SRAM macro area', `${f.kib(buffers.sramTotalBytes.value)} KiB x ${ppaEstimation.mm2PerKiBSram.value} mm2/KiB`, f.num(m.areaEstimate.sramMm2, 3), '[EST] PLACEHOLDER — OI-1'],
    ['**Total core area**', 'logic threshold + SRAM', `**${f.num(m.areaEstimate.totalMm2, 3)}**`, '[CALC] over [EST] inputs'],
    ['Threshold', 'REQ-PPA-002', f.num(m.areaEstimate.coreLimitMm2, 3), 'Decision'],
    ['Margin to threshold', 'threshold - total', f.num(m.areaEstimate.marginMm2, 3), '[CALC]'],
    [`Implied die area at ${f.pct(ppaEstimation.utilizationLimit.value)} % utilization`, 'total / utilization', f.num(m.areaEstimate.impliedDieMm2, 3), '[CALC]'],
  ],
);
w(`SRAM macros account for ${f.pct(m.areaEstimate.sramShareOfTotal)} % of the estimated core`);
w('area, so the single largest area uncertainty in the project is the unverified');
w('per-KiB macro figure. Confirming it is **open item OI-1** and it gates any');
w('meaningful area conclusion.');
w();

// ===========================================================================
// Criteria evaluation
// ===========================================================================

check(
  'C-BW-1',
  'No whole frame is resident on chip: deepest buffer < one active frame',
  `${f.pct(buffers.ringBytes.value / m.activeFrameBytes)} % of a frame`,
  '< 100 %',
  buffers.ringBytes.value < m.activeFrameBytes,
);
check(
  'C-BW-2',
  'SRAM allocation fits the fixed 32 KiB budget',
  `${f.kib(m.sramAllocation.totalAllocatedBytes)} KiB allocated`,
  `<= ${f.kib(m.sramAllocation.budgetBytes)} KiB`,
  m.sramAllocation.fits,
);
check(
  'C-BW-3',
  'Selected ring size is the largest safe power-of-two configuration',
  `${f.kib(buffers.ringBytes.value)} KiB`,
  `${f.kib(m.largestSafeRing.bytes)} KiB`,
  buffers.ringBytes.value === m.largestSafeRing.bytes,
);
check(
  'C-DMA-1',
  'DMA egress capability exceeds worst-case peak ingress',
  `${f.MBps(m.dmaReference.egressBps)} MB/s vs ${f.MBps(m.dmaReference.ingressBps, 'req')} MB/s`,
  'headroom > 1x',
  m.dmaReference.netDrainBps > 0,
);
check(
  'C-DMA-2',
  'Worst-case FIFO occupancy stays below the usable depth (no overrun) with the jitter allowance applied',
  `${f.num(m.dmaReference.peakOccupancyBytes, 1)} B of ${m.dmaReference.usableFifoBytes} B`,
  `< ${m.dmaReference.usableFifoBytes} B`,
  m.dmaReference.noOverrun,
);
check(
  'C-DMA-3',
  `Worst-case FIFO occupancy stays within the ${f.pct(bus.fifoOccupancyLimit.value)} % acceptance limit`,
  `${f.pct(m.dmaReference.peakOccupancyFraction)} %`,
  `<= ${f.pct(bus.fifoOccupancyLimit.value)} %`,
  m.dmaReference.withinFifoOccupancyLimit,
);
check(
  'C-DMA-4',
  'Video-DMA bus occupancy stays within the REQ-BUF-005 limit at the nominal SRAM assumption',
  `${f.pct(m.dmaReference.videoDmaOccupancy)} %`,
  `<= ${f.pct(bus.videoDmaOccupancyLimit.value)} %`,
  m.dmaReference.withinOccupancyLimit,
);
check(
  'C-DMA-5',
  'Aggregate bus utilization at the target core clock stays within the budget',
  `${f.pct(m.budgetAtTarget.total)} %`,
  `<= ${f.pct(bus.totalOccupancyLimit.value)} %`,
  m.budgetAtTarget.withinLimit,
);
check(
  'C-DMA-6',
  'Egress headroom meets the minimum acceptable ratio at the reference worst case',
  `${f.num(m.dmaReference.egressHeadroomRatio, 2)}x`,
  `>= ${f.num(bus.minEgressHeadroomRatio.value, 2)}x`,
  m.dmaReference.withinHeadroomLimit,
);
check(
  'C-DMA-7',
  'Drain-request threshold is at or below the bound imposed by the occupancy acceptance limit',
  `${bus.fifoRequestThresholdWords.value} words`,
  `<= ${m.maxRequestThresholdWords} words`,
  bus.fifoRequestThresholdWords.value <= m.maxRequestThresholdWords,
);
check(
  'C-DMA-8',
  'Selected clk_core target is at or above the acceptance floor derived from the service model',
  `${clocks.coreTargetHz.value / 1e6} MHz`,
  `>= ${m.minCoreHzAcceptable / 1e6} MHz`,
  clocks.coreTargetHz.value >= m.minCoreHzAcceptable,
);
check(
  'C-DMA-9',
  'The ADR-0002 25 MHz "minimum functional" claim is functionally correct (no overrun)',
  `${f.pct(m.dmaMinCore.peakOccupancyFraction)} % FIFO occupancy, no overrun`,
  'no overrun',
  m.dmaMinCore.noOverrun,
);
check(
  'C-DMA-10',
  'NEGATIVE: removing grant retention (REQ-BUS-008) must break an acceptance limit',
  `headroom ${f.num(m.dmaNoGrantRetention.egressHeadroomRatio, 2)}x, occupancy ${f.pct(m.dmaNoGrantRetention.videoDmaOccupancy)} %`,
  'must be unacceptable',
  !m.dmaNoGrantRetention.acceptable,
);
check(
  'C-DMA-11',
  'NEGATIVE: removing the slave ACK bound (REQ-BUS-007) must exhaust the jitter allowance',
  `${m.grantLatencyCyclesIfTimeoutBound} cyc grant latency`,
  `must exceed the ${m.grantLatencyCyclesWithJitter} cyc budget`,
  m.grantLatencyCyclesIfTimeoutBound > m.grantLatencyCyclesWithJitter,
);
check(
  'C-DMA-12',
  'NEGATIVE: removing both requirements must be a hard throughput failure',
  `egress ${f.MBps(m.dmaNeitherRequirement.egressBps)} MB/s vs ingress ${f.MBps(m.dmaNeitherRequirement.ingressBps, 'req')} MB/s`,
  'egress must fall below ingress',
  m.dmaNeitherRequirement.netDrainBps <= 0,
);
check(
  'C-EGR-1',
  'Profile B SPI link utilization within limit',
  `${f.pct(m.egressChecks.find((e) => e.profileId === 'B')!.utilization)} %`,
  `<= ${f.pct(egress.spiLinkUtilLimit.value)} %`,
  m.egressChecks.find((e) => e.profileId === 'B')!.withinLimit,
);
check(
  'C-PPA-1',
  'Programmed clock uncertainty covers the sum of enumerated uncertainty terms',
  `${f.num(timingBudget.sdcUncertaintyNs.value, 2)} ns vs ${f.num(m.uncertaintySumNs, 2)} ns`,
  'programmed >= sum',
  m.sdcUncertaintyCoversSum,
);
check(
  'C-PPA-2',
  'clk_core period leaves a workable logic budget after uncertainty and required slack',
  `${f.num(m.clockTargets[0]!.logicBudgetNs, 2)} ns of ${f.num(m.clockTargets[0]!.periodNs, 2)} ns`,
  '> 0 ns',
  m.clockTargets[0]!.logicBudgetNs > 0,
);
check(
  'C-PPA-3',
  'Video port input timing is feasible against the assumed sensor valid window',
  `${f.num(m.videoPortTiming.onChipBudgetNs, 2)} ns budget`,
  '> 0 ns',
  m.videoPortTiming.feasible,
);
check(
  'C-PPA-4',
  'Estimated core area within the REQ-PPA-002 threshold (over UNVERIFIED macro area — OI-1)',
  `${f.num(m.areaEstimate.totalMm2, 3)} mm2`,
  `<= ${f.num(m.areaEstimate.coreLimitMm2, 3)} mm2`,
  m.areaEstimate.withinLimit,
);

w('## 10. Machine-evaluated feasibility criteria');
w();
w('Criteria **C-DMA-10, C-DMA-11 and C-DMA-12 are negative criteria**: each asserts');
w('that a configuration *without* one of the newly derived requirements breaks. They');
w('pass when the unprotected configuration is shown to be unacceptable, which is the');
w('evidence that the requirement is load-bearing.');
w();
table(
  ['ID', 'Criterion', 'Observed', 'Limit', 'Result'],
  criteria.map((c) => [c.id, c.statement, c.observed, c.limit, f.bool(c.pass)]),
);

const failed = criteria.filter((c) => !c.pass);
w(`**${criteria.length - failed.length} of ${criteria.length} criteria pass.**`);
w();
if (failed.length > 0) {
  w('Failing criteria:');
  w();
  for (const c of failed) w(`- ${c.id}: ${c.statement} (observed ${c.observed}, limit ${c.limit})`);
  w();
}

// ===========================================================================
// Write outputs
// ===========================================================================

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'calc-tables.md'), `${out.join('\n')}\n`, 'utf8');

// --- bandwidth-buffer.csv ---------------------------------------------------

writeFileSync(
  join(OUT_DIR, 'bandwidth-buffer.csv'),
  csv([
    ['item', 'formula', 'value', 'unit', 'evidence', 'requirements'],
    ['bytes_per_pixel', 'input', geometry.bytesPerPixel.value, 'B/px', 'DECISION', 'REQ-VID-004'],
    ['active_width', 'input', geometry.activeWidthPx.value, 'px', 'DECISION', 'REQ-VID-005'],
    ['active_height', 'input', geometry.activeHeightLines.value, 'lines', 'DECISION', 'REQ-VID-005'],
    ['h_blank', 'input', geometry.hBlankPclk.value, 'cyc(clk_pix)', 'DECISION', 'REQ-VID-006'],
    ['v_blank', 'input', geometry.vBlankLines.value, 'lines', 'DECISION', 'REQ-VID-006'],
    ['active_bytes_per_line', 'W*bpp', m.activeBytesPerLine, 'B', 'CALC', 'REQ-VID-005'],
    ['words_per_line', 'activeBytesPerLine/4', m.wordsPerLine, 'words', 'CALC', 'REQ-BUF-005'],
    ['total_pclk_per_line', 'activeBytesPerLine+hBlank', m.totalPclkPerLine, 'cyc(clk_pix)', 'CALC', 'REQ-VID-006'],
    ['total_lines_per_frame', 'H+vBlank', m.totalLinesPerFrame, 'lines', 'CALC', 'REQ-VID-006'],
    ['pclk_per_frame', 'perLine*perFrame', m.pclkPerFrame, 'cyc(clk_pix)', 'CALC', 'REQ-VID-006'],
    ['active_frame_bytes', 'W*H*bpp', m.activeFrameBytes, 'B', 'CALC', 'REQ-BUF-002'],
    ['total_frame_bytes_at_pin_rate', 'pclkPerFrame*1B', m.totalFrameBytesAtPinRate, 'B', 'CALC', 'REQ-VID-006'],
    ['payload_efficiency', 'activeFrameBytes/totalFrameBytes', m.payloadEfficiency, 'fraction', 'CALC', 'REQ-VID-006'],
    ['qualification_overhead', '1-payloadEfficiency', 1 - m.payloadEfficiency, 'fraction', 'CALC', 'REQ-VID-006'],
    ['line_period_nominal', 'totalPclkPerLine/pclkNom', m.ratesNominal.linePeriodS, 's', 'CALC', 'REQ-VID-006'],
    ['line_period_worst', 'totalPclkPerLine/pclkMax', m.ratesWorst.linePeriodS, 's', 'CALC', 'REQ-VID-006'],
    ['frame_rate_nominal', 'pclkNom/pclkPerFrame', m.ratesNominal.framesPerSec, 'fps', 'CALC', 'REQ-VID-006'],
    ['frame_rate_worst', 'pclkMax/pclkPerFrame', m.ratesWorst.framesPerSec, 'fps', 'CALC', 'REQ-VID-006'],
    ['peak_pin_ingress_nominal', 'pclkNom*1B', m.ratesNominal.peakPinBps, 'B/s', 'CALC', 'REQ-VID-006'],
    ['peak_pin_ingress_worst', 'pclkMax*1B', m.ratesWorst.peakPinBps, 'B/s', 'CALC', 'REQ-VID-006'],
    ['frame_avg_rate_nominal', 'activeFrameBytes/framePeriod', m.ratesNominal.frameAvgBps, 'B/s', 'CALC', 'REQ-VID-006'],
    ['frame_avg_rate_worst', 'activeFrameBytes/framePeriod', m.ratesWorst.frameAvgBps, 'B/s', 'CALC', 'REQ-VID-006'],
    ['line_avg_rate_nominal', 'activeBytesPerLine/linePeriod', m.ratesNominal.lineAvgBps, 'B/s', 'CALC', 'REQ-BUF-005'],
    ['line_avg_rate_worst', 'activeBytesPerLine/linePeriod', m.ratesWorst.lineAvgBps, 'B/s', 'CALC', 'REQ-BUF-005'],
    ['fifo_usable_bytes_nominal', 'usableWordsNom*4', m.fifoBytesNominal, 'B', 'CALC', 'REQ-BUF-002'],
    ['fifo_usable_bytes_worst', 'usableWordsWorst*4', m.fifoBytesWorst, 'B', 'CALC', 'REQ-BUF-002'],
    ['fifo_fill_time_worst', 'usableBytesWorst/peakIngressWorst', m.fifoBytesWorst / m.ratesWorst.peakPinBps, 's', 'CALC', 'REQ-BUF-005'],
    ['ring_bytes', 'input', buffers.ringBytes.value, 'B', 'DECISION', 'REQ-BUF-002'],
    ['ring_fill_time_worst', 'ringBytes/peakIngressWorst', buffers.ringBytes.value / m.ratesWorst.peakPinBps, 's', 'CALC', 'REQ-BUF-002'],
    ['ring_depth_lines', 'ringBytes/activeBytesPerLine', buffers.ringBytes.value / m.activeBytesPerLine, 'lines', 'CALC', 'REQ-BUF-002'],
    ['ring_frame_fraction', 'ringBytes/activeFrameBytes', buffers.ringBytes.value / m.activeFrameBytes, 'fraction', 'CALC', 'REQ-BUF-002'],
    ['sram_total_allocated', 'ring+scratch+reserve', m.sramAllocation.totalAllocatedBytes, 'B', 'CALC', 'REQ-PPA-003'],
    ['sram_budget', 'input', m.sramAllocation.budgetBytes, 'B', 'FIXED', 'REQ-PPA-003'],
    ['full_frame_over_budget_ratio', 'activeFrameBytes/sramBudget', m.frameBufferOverBudget.singleFrameVsTotalSram, 'ratio', 'CALC', 'REQ-BUF-001'],
    ['largest_safe_ring', 'max power-of-two within cap and allocation', m.largestSafeRing.bytes, 'B', 'CALC', 'REQ-BUF-002'],
    ...m.profileModels.flatMap((p) => [
      [`profile_${p.profile.id}_peak_fifo_ingress`, 'pclk/hDec', p.peakFifoIngressBps, 'B/s', 'CALC', 'REQ-BUF-005'],
      [`profile_${p.profile.id}_sustained`, 'keptFrameBytes*keptFps', p.sustainedBps, 'B/s', 'CALC', 'REQ-PPA-005'],
    ]),
  ] as readonly (readonly (string | number)[])[]),
  'utf8',
);

// --- dma-service.csv -------------------------------------------------------

writeFileSync(
  join(OUT_DIR, 'dma-service.csv'),
  csv([
    ['item', 'formula', 'value', 'unit', 'evidence', 'requirements'],
    ['cycles_per_word_nominal', 'input', bus.cyclesPerWordNominal.value, 'cyc/word', 'ASSUMPTION', 'REQ-DMA-001'],
    ['slave_ack_max_cycles', 'input', bus.slaveAckMaxCycles.value, 'cyc', 'ASSUMPTION', 'REQ-BUS-007'],
    ['bus_timeout_cycles', 'input', bus.busTimeoutCycles.value, 'cyc', 'DECISION', 'REQ-BUS-003'],
    ['fifo_request_threshold_words', 'input', bus.fifoRequestThresholdWords.value, 'words', 'ASSUMPTION', 'REQ-DMA-002'],
    ['fifo_high_warn_words', 'input', bus.fifoHighWarnWords.value, 'words', 'ASSUMPTION', 'REQ-OBS-002'],
    ['dma_run_limit_words', 'input', bus.dmaRunLimitWords.value, 'words', 'ASSUMPTION', 'REQ-DMA-005'],
    ['jitter_allowance_cycles', 'input', bus.jitterAllowanceCycles.value, 'cyc', 'ASSUMPTION', 'REQ-DMA-004'],
    ['grant_latency_modelled', 'sum of enumerated terms', m.grantLatencyCyclesModelled, 'cyc', 'CALC', 'REQ-DMA-003'],
    ['grant_latency_budgeted', 'modelled+jitter', m.grantLatencyCyclesWithJitter, 'cyc', 'CALC', 'REQ-DMA-003'],
    ['grant_latency_if_timeout_bound', 'modelled-ackBound+timeout', m.grantLatencyCyclesIfTimeoutBound, 'cyc', 'CALC', 'REQ-BUS-007'],
    ['required_sustained_dma_rate', 'activeBytesPerLine/linePeriodWorst', m.ratesWorst.lineAvgBps, 'B/s', 'CALC', 'REQ-DMA-001'],
    ['required_burst_dma_rate', 'peakIngressWorst', m.ratesWorst.peakPinBps, 'B/s', 'CALC', 'REQ-DMA-001'],
    ['dma_egress_capability', 'coreHz/cyclesPerWord*4', m.dmaReference.egressBps, 'B/s', 'CALC', 'REQ-DMA-001'],
    ['egress_headroom_ratio', 'egress/ingress', m.dmaReference.egressHeadroomRatio, 'ratio', 'CALC', 'REQ-DMA-001'],
    ['net_drain_rate', 'egress-ingress', m.dmaReference.netDrainBps, 'B/s', 'CALC', 'REQ-DMA-002'],
    ['peak_fifo_occupancy_bytes', 'thresholdBytes+ingress*grantLatency', m.dmaReference.peakOccupancyBytes, 'B', 'CALC', 'REQ-DMA-007'],
    ['peak_fifo_occupancy_fraction', 'peak/usable', m.dmaReference.peakOccupancyFraction, 'fraction', 'CALC', 'REQ-DMA-007'],
    ['starvation_tolerance_from_empty', 'usableBytes/peakIngress', m.dmaReference.starvationToleranceFromEmptyS, 's', 'CALC', 'REQ-DMA-002'],
    ['starvation_tolerance_from_threshold', '(usable-threshold)/peakIngress', m.dmaReference.starvationToleranceFromThresholdS, 's', 'CALC', 'REQ-DMA-002'],
    ['deadline_margin', 'toleranceFromThreshold-grantLatency', m.dmaReference.starvationToleranceFromThresholdS - m.dmaReference.grantLatencyS, 's', 'CALC', 'REQ-DMA-004'],
    ['video_dma_bus_occupancy', 'keptWordsPerLine*cycPerWord/(linePeriod*coreHz)', m.dmaReference.videoDmaOccupancy, 'fraction', 'CALC', 'REQ-BUF-005'],
    ['m0_max_blocking', 'runLimit*cycPerWord/coreHz', m.dmaReference.m0BlockingS, 's', 'CALC', 'REQ-BUS-002'],
    ['aggregate_bus_utilization_target', 'sum of budget lines', m.budgetAtTarget.total, 'fraction', 'CALC', 'REQ-DMA-006'],
    ['aggregate_bus_utilization_min_core', 'sum of budget lines', m.budgetAtMin.total, 'fraction', 'CALC', 'REQ-DMA-006'],
    ['active_line_duty', 'ingress/egress', m.dmaReference.activeLineDuty, 'fraction', 'CALC', 'REQ-BUF-005'],
    ['max_request_threshold_words', '(occLimit*usable-ingress*grantLatency)/4', m.maxRequestThresholdWords, 'words', 'CALC', 'REQ-DMA-002'],
    ['min_core_hz_functional', 'sweep: lowest with no overrun', m.minCoreHzFunctional, 'Hz', 'CALC', 'REQ-CLK-001'],
    ['min_core_hz_acceptable', 'sweep: lowest meeting all acceptance limits', m.minCoreHzAcceptable, 'Hz', 'CALC', 'REQ-CLK-001'],
    ['core_clock_frequency_margin', 'target/acceptableFloor-1', m.coreClockFrequencyMargin, 'fraction', 'CALC', 'REQ-CLK-001'],
    ...m.degradationCases.map((d) => [
      `degradation_${d.cyclesPerWord}cyc_${d.grantLatencyCycles}cyc_acceptable`,
      d.label,
      String(d.acceptable),
      'bool',
      'CALC',
      'REQ-BUS-007;REQ-BUS-008',
    ]),
    ...m.dmaWaitStateSweep.map((d) => [
      `waitstate_sweep_${d.cyclesPerWord}cyc_occupancy`,
      'keptWordsPerLine*cycPerWord/(linePeriod*coreHz)',
      d.videoDmaOccupancy,
      'fraction',
      'CALC',
      'REQ-DMA-001',
    ]),
    ...m.egressChecks.map((e) => [
      `spi_utilization_profile_${e.profileId}`,
      'sustained/spiLineRate',
      e.utilization,
      'fraction',
      'CALC',
      'REQ-DMA-008',
    ]),
    ...criteria.map((c) => [`criterion_${c.id}`, c.statement, c.pass ? 'PASS' : 'FAIL', 'bool', 'CALC', '—']),
  ] as readonly (readonly (string | number)[])[]),
  'utf8',
);

// --- ppa-handoff.csv -------------------------------------------------------

writeFileSync(
  join(OUT_DIR, 'ppa-handoff.csv'),
  csv([
    ['item', 'formula', 'value', 'unit', 'evidence', 'requirements'],
    ['external_jitter', 'input', timingBudget.externalJitterNs.value, 'ns', 'EST', 'REQ-PPA-008'],
    ['clock_tree_skew', 'input', timingBudget.clockTreeSkewNs.value, 'ns', 'EST', 'REQ-PPA-008'],
    ['ocv_margin', 'input', timingBudget.ocvMarginNs.value, 'ns', 'EST', 'REQ-PPA-008'],
    ['uncertainty_sum', 'jitter+skew+ocv', m.uncertaintySumNs, 'ns', 'CALC', 'REQ-PPA-008'],
    ['sdc_clock_uncertainty', 'input', timingBudget.sdcUncertaintyNs.value, 'ns', 'DECISION', 'REQ-PPA-008'],
    ['required_setup_slack', 'input', timingBudget.requiredSetupSlackNs.value, 'ns', 'DECISION', 'REQ-PPA-001'],
    ...m.clockTargets.flatMap((c) => [
      [`${c.name}_period`, '1e9/targetHz', c.periodNs, 'ns', 'CALC', 'REQ-PPA-001'],
      [`${c.name}_logic_budget`, 'period-uncertainty-requiredSlack', c.logicBudgetNs, 'ns', 'CALC', 'REQ-PPA-008'],
    ]),
    ['video_port_valid_window', 'input', m.videoPortTiming.validWindowNs, 'ns', 'EST', 'REQ-PPA-008'],
    ['video_port_onchip_budget', 'validWindow-uncertainty', m.videoPortTiming.onChipBudgetNs, 'ns', 'CALC', 'REQ-PPA-008'],
    ['logic_area_at_subtotal', 'kGE*um2PerGE', m.areaEstimate.logicMm2, 'mm2', 'EST', 'REQ-PPA-002'],
    ['logic_area_at_threshold', 'kGELimit*um2PerGE', m.areaEstimate.logicLimitMm2, 'mm2', 'EST', 'REQ-PPA-002'],
    ['sram_macro_area', 'KiB*mm2PerKiB', m.areaEstimate.sramMm2, 'mm2', 'EST-PLACEHOLDER', 'REQ-PPA-002'],
    ['total_core_area', 'logicThreshold+sram', m.areaEstimate.totalMm2, 'mm2', 'CALC-over-EST', 'REQ-PPA-002'],
    ['core_area_threshold', 'input', m.areaEstimate.coreLimitMm2, 'mm2', 'DECISION', 'REQ-PPA-002'],
    ['area_margin', 'threshold-total', m.areaEstimate.marginMm2, 'mm2', 'CALC', 'REQ-PPA-002'],
    ['implied_die_area', 'total/utilizationLimit', m.areaEstimate.impliedDieMm2, 'mm2', 'CALC', 'REQ-PPA-007'],
    ['sram_share_of_core_area', 'sram/total', m.areaEstimate.sramShareOfTotal, 'fraction', 'CALC', 'REQ-PPA-002'],
    ['power_budget', 'input', ppaEstimation.powerLimitMw.value, 'mW', 'EST', 'REQ-PPA-004'],
    ['utilization_limit', 'input', ppaEstimation.utilizationLimit.value, 'fraction', 'DECISION', 'REQ-PPA-007'],
  ] as readonly (readonly (string | number)[])[]),
  'utf8',
);

// ---------------------------------------------------------------------------

process.stdout.write(`${out.join('\n')}\n`);
process.stderr.write(
  `\nWrote ${OUT_DIR}/calc-tables.md, bandwidth-buffer.csv, dma-service.csv, ppa-handoff.csv\n`,
);
process.stderr.write(
  `Criteria: ${criteria.length - failed.length}/${criteria.length} pass\n`,
);

if (failed.length > 0) {
  process.stderr.write(
    `FEASIBILITY CRITERIA FAILED: ${failed.map((c) => c.id).join(', ')}\n`,
  );
  process.exit(1);
}
