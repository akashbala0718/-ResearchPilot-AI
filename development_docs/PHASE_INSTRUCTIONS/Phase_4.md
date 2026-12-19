# Phase 4 — Candidate Research Gaps and Agentic Workflow

## Goal
Coordinate research tasks through a bounded, observable workflow and derive cautious candidate gaps from the collected corpus.

## Tasks
1. Design a typed workflow state and explicit stages: plan, discover, select, ingest, retrieve, analyse, verify, report.
2. Use LangGraph only if it adds value and is compatible with the current stack; otherwise use a small explicit state machine and document the decision.
3. Add bounded retries, timeouts, and clear failure states.
4. Analyse paper limitations and future-work statements plus underexplored combinations in the retrieved corpus.
5. Return candidate gaps with supporting paper/chunk references and rationale.
6. State corpus scope and limitations; do not claim global novelty.
7. Add tests for state transitions, failures, and evidence traceability.

## Acceptance criteria
- A research task runs through observable bounded stages.
- Failures are surfaced and do not create infinite loops.
- Candidate gaps include traceable evidence and caveats.
