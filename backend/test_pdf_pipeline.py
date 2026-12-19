import asyncio

from app.research_service import search_papers
from app.pdf_service import download_pdf, extract_text_from_pdf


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
    print("Saved at:", pdf_path)

    print("\nExtracting PDF text...")

    extracted_data = extract_text_from_pdf(pdf_path)

    print("Total pages:", extracted_data["total_pages"])

    print("\nFirst page text preview:\n")

    if extracted_data["pages"]:
        print(extracted_data["pages"][0]["text"][:1500])


if __name__ == "__main__":
    asyncio.run(main())