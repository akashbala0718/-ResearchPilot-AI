# Phase 3 — Evidence Verification and Contradiction Analysis

## Goal
Break a research question into claims and classify evidence supporting or challenging each claim.

## Tasks
1. Define typed schemas for claims, evidence, support status, and disagreement analysis.
2. Extract atomic claims from the generated synthesis.
3. Link each claim to exact retrieved chunk IDs.
4. Classify evidence as `supported`, `partially_supported`, `conflicting_evidence`, or `insufficient_evidence`.
5. Identify potentially conflicting findings and compare study context: dataset/population, task, model, metrics, experimental conditions, and limitations.
6. Distinguish true disagreement from results that are not directly comparable.
7. Add tests for all status classes and citation provenance.

## Acceptance criteria
- Every material claim has traceable evidence or an explicit no-evidence status.
- Contradiction output explains why findings may differ.
- The system does not overstate certainty or scientific validity.
