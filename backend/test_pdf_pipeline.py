import asyncio

from app.research_service import search_papers
from app.pdf_service import download_pdf, extract_text_from_pdf
from app.chunking_service import create_chunks


async def main():

    print("Searching for research papers...")

    results = await search_papers(
        topic="Retrieval Augmented Generation",
        limit=10
    )

    papers = results["papers"]

    print(f"Found {len(papers)} papers.")

    paper = next(
        (p for p in papers if p.get("pdf_url")),
        None
    )

    if not paper:
        print("No papers with PDF URLs were found.")
        return

    print("\nSelected paper:")
    print(paper["title"])

    print("\nDownloading PDF...")

    pdf_path = await download_pdf(
        pdf_url=paper["pdf_url"],
        paper_id=paper["id"]
    )

    print("PDF downloaded successfully!")

    print("\nExtracting PDF text...")

    extracted_data = extract_text_from_pdf(pdf_path)

    print("Total pages:", extracted_data["total_pages"])

    print("\nCreating text chunks...")

    chunk_data = create_chunks(
        pages=extracted_data["pages"],
        paper_id=paper["id"],
        chunk_size=500,
        overlap=50
    )

    print("Total chunks:", chunk_data["total_chunks"])

    print("\nFirst three chunks:\n")

    for chunk in chunk_data["chunks"][:3]:

        print("------------------------------")
        print("Chunk ID:", chunk["chunk_id"])
        print("Page:", chunk["page_number"])
        print("Word count:", chunk["word_count"])
        print("Text preview:")
        print(chunk["text"][:300])
        print()

    print("PDF processing and chunking completed!")


if __name__ == "__main__":
    asyncio.run(main())