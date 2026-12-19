import re

import httpx

from app.config import settings

OPENALEX_URL = "https://api.openalex.org/works"
OPENALEX_ID_PATTERN = re.compile(r"^W[0-9]+$")
CANONICAL_OPENALEX_PREFIX = "https://openalex.org/"


def normalize_openalex_work_id(raw_id: str) -> str:
    """Validate and normalize an OpenAlex work identifier to 'W<digits>'.

    Accepts either 'W4389519118' or 'https://openalex.org/W4389519118'.
    Rejects arbitrary URLs, query parameters, fragments, or path traversals.
    """
    if not isinstance(raw_id, str):
        raise ValueError("OpenAlex paper ID must be a string.")

    cleaned = raw_id.strip()
    if not cleaned:
        raise ValueError("OpenAlex paper ID must not be empty.")

    if cleaned.startswith(CANONICAL_OPENALEX_PREFIX):
        short_id = cleaned[len(CANONICAL_OPENALEX_PREFIX) :]
    else:
        short_id = cleaned

    if not OPENALEX_ID_PATTERN.fullmatch(short_id):
        raise ValueError(
            "Invalid OpenAlex paper ID. Expected 'W<digits>' or "
            "'https://openalex.org/W<digits>'."
        )
    return short_id


def canonical_openalex_url(raw_id: str) -> str:
    """Return the canonical 'https://openalex.org/W<digits>' URL for a validated ID."""
    return f"{CANONICAL_OPENALEX_PREFIX}{normalize_openalex_work_id(raw_id)}"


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


def normalize_openalex_work(work: dict) -> dict:
    """Normalize a single OpenAlex work object into ResearchPilot's paper dict."""
    abstract = reconstruct_abstract(work.get("abstract_inverted_index"))

    best_location = work.get("best_oa_location") or {}
    primary_location = work.get("primary_location") or {}
    pdf_url = best_location.get("pdf_url")
    landing_page_url = best_location.get("landing_page_url") or primary_location.get(
        "landing_page_url"
    )

    if not pdf_url:
        for location in work.get("locations", []):
            if location.get("is_oa") and location.get("pdf_url"):
                pdf_url = location.get("pdf_url")
                if not landing_page_url:
                    landing_page_url = location.get("landing_page_url")
                break

    authors = []
    for authorship in work.get("authorships") or []:
        author_obj = authorship.get("author") if isinstance(authorship, dict) else None
        display_name = author_obj.get("display_name") if isinstance(author_obj, dict) else None
        if display_name:
            authors.append(display_name)

    return {
        "id": work.get("id"),
        "title": work.get("title"),
        "abstract": abstract,
        "pdf_url": pdf_url,
        "landing_page_url": landing_page_url,
        "publication_year": work.get("publication_year"),
        "doi": work.get("doi"),
        "authors": authors,
        "open_access": (work.get("open_access") or {}).get("is_oa"),
    }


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

    papers = [
        normalize_openalex_work(work)
        for work in data.get("results", [])
    ]

    return {
        "total_results": data.get("meta", {}).get("count", 0),
        "papers": papers
    }


async def fetch_paper_by_id(paper_id: str) -> dict:
    """Fetch authoritative metadata for a single validated OpenAlex work ID."""
    short_id = normalize_openalex_work_id(paper_id)
    url = f"{OPENALEX_URL}/{short_id}"
    params = {}
    if settings.OPENALEX_API_KEY:
        params["api_key"] = settings.OPENALEX_API_KEY

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(url, params=params)
        response.raise_for_status()

    work = response.json()
    normalized = normalize_openalex_work(work)
    if not normalized.get("id"):
        normalized["id"] = f"{CANONICAL_OPENALEX_PREFIX}{short_id}"
    return normalized
