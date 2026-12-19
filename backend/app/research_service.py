import httpx

from app.config import settings

OPENALEX_URL = "https://api.openalex.org/works"


def reconstruct_abstract(inverted_index):
    if not inverted_index:
        return None

    words = {}

    for word, positions in inverted_index.items():
        for position in positions:
            words[position] = word

    return " ".join(
        words[position]
        for position in sorted(words)
    )


async def search_papers(topic: str, limit: int = 10):

    params = {
        "search": topic,
        "per_page": limit,
        "api_key": settings.OPENALEX_API_KEY
    }

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(OPENALEX_URL, params=params)
        response.raise_for_status()

    data = response.json()

    papers = []

    for work in data.get("results", []):

        abstract = reconstruct_abstract(
            work.get("abstract_inverted_index")
        )

        best_location = work.get("best_oa_location") or {}
        pdf_url = best_location.get("pdf_url")

        if not pdf_url:
            for location in work.get("locations", []):
                if location.get("is_oa") and location.get("pdf_url"):
                    pdf_url = location.get("pdf_url")
                    break

        papers.append({
            "id": work.get("id"),
            "title": work.get("title"),
            "abstract": abstract,
            "pdf_url": pdf_url,
            "publication_year": work.get("publication_year"),
            "doi": work.get("doi"),
            "authors": [
                author["author"]["display_name"]
                for author in work.get("authorships", [])
            ],
            "open_access": work.get("open_access", {}).get("is_oa")
        })

    return {
        "total_results": data.get("meta", {}).get("count", 0),
        "papers": papers
    }