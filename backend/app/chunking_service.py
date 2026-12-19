import re


def clean_text(text: str):

    if not text:
        return ""

    # Remove unnecessary whitespace
    text = re.sub(r"\s+", " ", text)

    # Remove leading and trailing spaces
    text = text.strip()

    return text


def create_chunks(
    pages: list,
    paper_id: str,
    chunk_size: int = 500,
    overlap: int = 50
):

    if chunk_size <= 0:
        raise ValueError("Chunk size must be greater than zero.")

    if overlap < 0 or overlap >= chunk_size:
        raise ValueError(
            "Overlap must be non-negative and smaller than chunk size."
        )

    chunks = []

    for page in pages:

        page_number = page["page_number"]

        cleaned_text = clean_text(page["text"])

        if not cleaned_text:
            continue

        words = cleaned_text.split()

        start = 0
        chunk_index = 1

        while start < len(words):

            end = start + chunk_size

            chunk_words = words[start:end]

            chunk_text = " ".join(chunk_words)

            chunks.append({
                "chunk_id": f"{paper_id}_page_{page_number}_chunk_{chunk_index}",
                "paper_id": paper_id,
                "page_number": page_number,
                "chunk_index": chunk_index,
                "word_count": len(chunk_words),
                "text": chunk_text
            })

            if end >= len(words):
                break

            start = end - overlap
            chunk_index += 1

    return {
        "total_chunks": len(chunks),
        "chunks": chunks
    }