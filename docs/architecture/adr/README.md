# Architecture Decision Records (ADRs)

An ADR captures a single architectural decision: the context that forced it, the
candidates that were compared, the selection, the consequences (including the
bad ones), and the requirement IDs it creates. The
[decision log](../decision-log.md) is the one-line-per-decision index; ADRs hold
the reasoning.

## Index

| ADR | Title | Status | Story task |
| --- | --- | --- | --- |
| [ADR-0001](ADR-0001-video-input-interface-and-buffer-strategy.md) | Video input interface, pixel format, and on-chip buffer strategy | Proposed | `57bc6886-257d-4c12-92e0-abb998857ca1` |
| [ADR-0002](ADR-0002-control-bus-peripheral-and-clock-baseline.md) | Control plane, bus protocol, peripheral baseline, and clock assumptions | Proposed | `839a9ab0-dcdf-4397-ad21-733e8d8a8764` |

## Conventions

- **Status** is one of `Proposed`, `Approved`, `Superseded by ADR-nnnn`,
  `Rejected`. Only a human gate review may move an ADR to `Approved`; automated
  contributors leave ADRs `Proposed`.
- ADRs are **immutable once approved**. A changed decision means a new ADR that
  supersedes the old one, plus a new decision-log row.
- Every ADR must name the alternatives it rejected and why. "Not considered" and
  "considered and rejected" are different states and must be distinguishable.
- Numeric claims carry an evidence label: `[CALC]` for reproducible arithmetic,
  `[EST]` for unbacked engineering estimates. Measured results must cite the
  report they came from.
- Documentation structure and register/interrupt conventions follow the
  [OpenTitan](https://github.com/lowRISC/opentitan) project's practice where a
  project-specific convention does not already exist; deliberate divergences are
  documented in the ADR that makes them.
