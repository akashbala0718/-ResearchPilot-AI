# ResearchPilot — Testing Requirements

## Existing pipeline regression
Preserve and test:
- OpenAlex search returns normalised paper metadata.
- Missing abstract and missing PDF URL are handled.
- PDF download rejects non-HTTPS URLs and oversized/non-PDF responses.
- PDF extraction preserves page numbers and handles empty pages.
- Chunking validates chunk size/overlap and preserves paper/page/chunk identifiers.

## Embedding and retrieval
- Verify provider authentication without printing credentials.
- Verify returned vector dimension and finite numeric values.
- Verify batch handling and provider error handling.
- Verify query and document embeddings use the same model.
- Verify top-k results include correct paper/page/chunk provenance.
- Test empty query, empty corpus, and invalid top-k.

## RAG
- Answer includes citations to retrieved chunks.
- No citation can be emitted for a chunk that was not retrieved.
- Insufficient evidence produces an explicit uncertainty response.
- Prompt-injection text inside a paper is treated as untrusted document content.

## Evidence and contradiction analysis
- Claims map to one or more exact evidence chunk IDs.
- Support labels are constrained to the documented set.
- Apparent disagreement is compared by methods, datasets, metrics, and conditions.
- The system distinguishes genuine disagreement from non-comparable experiments.

## Research gaps
- Output references the corpus passages/limitations used.
- Output is labelled as candidate gap(s).
- The system does not assert that no research exists globally.

## API and frontend
- Validate request schemas and error codes.
- Test loading, empty, error, and success states.
- Test that citations open or reveal the correct source metadata.
- Ensure secrets are never returned in API responses.

## End-to-end
Run a representative question through discovery, ingestion, indexing, retrieval, synthesis, and report generation. Record exact configuration and results.

## Evaluation
Use a documented set of questions and expected relevant papers/passages. Report measured Recall@K/MRR and citation/faithfulness checks only when actually calculated.
