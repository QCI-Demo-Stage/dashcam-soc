# Dashcam SOC — Documentation

## Current baseline

| Document | Purpose | Status |
| --- | --- | --- |
| [Operating Assumptions Baseline](architecture/operating-assumptions-baseline.md) | The controlled decision package: video interface, pixel format, geometry/rate, buffering strategy, control plane, bus, peripherals, clocks, PPA thresholds, exclusions | **Proposed** |
| [ADR-0001 — Video input and buffer strategy](architecture/adr/ADR-0001-video-input-interface-and-buffer-strategy.md) | Candidate comparison and decision for the video input path and limited-streaming buffer model | Proposed |
| [ADR-0002 — Control, bus, peripheral, clock baseline](architecture/adr/ADR-0002-control-bus-peripheral-and-clock-baseline.md) | Candidate comparison and decision for the control plane, interconnect, peripheral set, watchdog, clocks and CDC | Proposed |
| [Video input timing contract](architecture/interface-contracts/video-input-timing-contract.md) | Normative pin-level contract for RTL and for the testbench BFM/checker | Proposed |
| [Preliminary PPA acceptance thresholds](architecture/ppa-acceptance-thresholds.md) | Numeric acceptance limits with explicit evidence classes | Proposed |
| [Architecture decision log](architecture/decision-log.md) | One row per decision, with rejected alternatives and revisit triggers | Living |
| [Requirement register and traceability](requirements/requirement-register-and-traceability.md) | Provisional `REQ-*` register and the traceability matrix | Provisional |

## Feasibility analysis

| Document | Purpose | Status |
| --- | --- | --- |
| [Feasibility record (FEAS-REC-001)](feasibility/feasibility-record.md) | Story-level conclusion, findings, escalations, change requests, physical-flow prerequisite status, audit trail | **Proposed** |
| [Capture bandwidth and buffer budget](feasibility/capture-bandwidth-and-buffer-budget.md) | Input data rate, active/total frame memory, buffering depth and margin, largest safe configuration, quantified overflow/drop behaviour | Proposed |
| [DMA service and arbitration budget](feasibility/dma-service-and-arbitration-budget.md) | Sustained/burst DMA rate, bus-utilization budget, arbitration effects, maximum service latency, no-overrun criteria | Proposed |
| [Preliminary PPA assumptions and handoff](feasibility/ppa-validation-assumptions-and-handoff.md) | Timing targets and clock uncertainty, area/power assumptions, SRAM/macro dependencies, flow observation points, risks, fallbacks, external prerequisites | Proposed |
| [Calculation workbook](../tools/feasibility/) | Executable TypeScript workbook deriving every `[CALC]` figure and evaluating 20 feasibility criteria | — |

## Reading order

1. **Operating Assumptions Baseline** — what was selected, in one place.
2. **ADR-0001 / ADR-0002** — why, and what was rejected.
3. **Video input timing contract** — the level of detail RTL and testbench work
   needs.
4. **PPA thresholds** — what the feasibility and physical work must test against.
5. **Requirement register** — the identifiers everything else cites.
6. **Feasibility record** — whether the selected assumptions actually work, and
   what a human still has to decide. Start at
   [`feasibility/README.md`](feasibility/README.md).

## Status of this baseline

Everything in this revision is **Proposed** and awaits the Architecture Freeze
gate. Nothing here is approved, and no figure labelled `[EST]` has measured
backing. Open items OI-1 … OI-6 are listed in
[§2 of the baseline](architecture/operating-assumptions-baseline.md#2-status-evidence-class-and-open-items-transparency-statement)
and must be resolved by a human owner before freeze.

The prior story's scope/SRS/governance package is held as a separate
documentation artifact and was not present in this repository when this baseline
was authored; the `REQ-*` identifiers here are therefore provisional pending
reconciliation with the SRS (OI-3).

The feasibility record adds open items **OI-7 … OI-10** and raises three change
requests (**CR-F-001 … CR-F-003**) against published figures in the baseline,
ADR-0001, and ADR-0002. Until those are decided, the ingress-rate figure in
REQ-VID-006 and the drain-deadline figure in REQ-BUF-005 are **known to be
optimistic**; the corrected values are in the feasibility record.

**No physical-implementation flow has been run.** No OpenLane, OpenROAD, or
equivalent execution has been performed, configured, scheduled, or triggered, and
its prerequisites — repository reference, branch, PDK configuration, tool access —
are all unsatisfied.

## Conventions

- Architecture decisions live in ADRs (see [the ADR index](architecture/adr/README.md)).
- Numeric claims are labelled `[CALC]` (reproducible arithmetic) or `[EST]`
  (engineering estimate, unverified). Unlabelled numbers are decisions.
- Storage is binary (1 KiB = 1024 B); rates are decimal (1 MB/s = 10⁶ B/s).
  Rounding is directional: required quantities round up, available capability and
  margins round down, so rounding cannot manufacture margin.
- `[CALC]` figures in the feasibility analysis are produced by an executable
  workbook ([`tools/feasibility/`](../tools/feasibility/)) rather than by hand, so
  they can be regenerated and diffed.
- [OpenTitan](https://github.com/lowRISC/opentitan) is the reference for block
  structure, register/interrupt conventions, CDC discipline, and documentation
  style; divergences are documented where they are made.
