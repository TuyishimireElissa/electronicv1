# ADR 0006: Mains and high-voltage training is virtual only

Status: Accepted. Date: cycle 2.

## Context

The brief includes household AC and high-energy DC systems. Real mains and high-energy work can kill. An educational simulator can teach the principles without encouraging live work.

## Decision

- Household AC, mains distribution, high-energy DC, battery banks above safe voltage and inverter output stages are **virtual only**. The application shows calculations, diagrams and measurement rules. It does not provide instructions for energising or working on real installations.
- Any future real-world instruction must state qualified supervision, isolation, protection and the applicable local requirement. It must not be written as an invitation to work on live equipment.
- Low-voltage physical training kits, if added later, must be isolated and must not use mains.

## Local requirements

Rwanda requirements were researched from the sources recorded in `docs/ENGINEERING_RESEARCH.md`. The sources disagree on one standard number, and some secondary pages are not authoritative. The application states no legal requirement beyond what those sources support.

## Consequences

- Mains-related content is labelled "virtual only" in the capability inventory.
- No mains measurement instrument is connected to a physical input.
