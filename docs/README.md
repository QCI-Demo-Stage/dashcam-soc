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

## Reading order

1. **Operating Assumptions Baseline** — what was selected, in one place.
2. **ADR-0001 / ADR-0002** — why, and what was rejected.
3. **Video input timing contract** — the level of detail RTL and testbench work
   needs.
4. **PPA thresholds** — what the feasibility and physical work must test against.
5. **Requirement register** — the identifiers everything else cites.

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

## Conventions

- Architecture decisions live in ADRs (see [the ADR index](architecture/adr/README.md)).
- Numeric claims are labelled `[CALC]` (reproducible arithmetic) or `[EST]`
  (engineering estimate, unverified). Unlabelled numbers are decisions.
- [OpenTitan](https://github.com/lowRISC/opentitan) is the reference for block
  structure, register/interrupt conventions, CDC discipline, and documentation
  style; divergences are documented where they are made.
