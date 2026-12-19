import re
from pathlib import Path
from urllib.parse import urlparse

import httpx
from pypdf import PdfReader

from app.config import settings


PDF_STORAGE_DIR = settings.PDF_STORAGE_DIR
MAX_PDF_SIZE = 30 * 1024 * 1024  # 30 MB


async def download_pdf(pdf_url: str, paper_id: str):

    parsed_url = urlparse(pdf_url)

    if parsed_url.scheme != "https" or not parsed_url.hostname:
        raise ValueError("Only valid HTTPS PDF URLs are allowed.")

    PDF_STORAGE_DIR.mkdir(parents=True, exist_ok=True)

    safe_filename = re.sub(
        r"[^a-zA-Z0-9_-]",
        "_",
        paper_id
    )

    pdf_path = PDF_STORAGE_DIR / f"{safe_filename}.pdf"
    temporary_path = PDF_STORAGE_DIR / f"{safe_filename}.part"

    try:
        async with httpx.AsyncClient(
            timeout=60.0,
            follow_redirects=True
        ) as client:

            async with client.stream("GET", pdf_url) as response:

                response.raise_for_status()

                total_size = 0
                first_chunk = True

                with open(temporary_path, "wb") as file:

                    async for chunk in response.aiter_bytes():

                        total_size += len(chunk)

                        if total_size > MAX_PDF_SIZE:
                            raise ValueError(
                                "PDF exceeds the 30 MB size limit."
                            )

                        if first_chunk:
                            if not chunk.startswith(b"%PDF-"):
                                raise ValueError(
                                    "The downloaded file is not a valid PDF."
                                )

                            first_chunk = False

                        file.write(chunk)

                if first_chunk:
                    raise ValueError("The downloaded file is empty.")

        temporary_path.replace(pdf_path)

    finally:
        if temporary_path.exists():
            temporary_path.unlink()

    return str(pdf_path)


def extract_text_from_pdf(pdf_path: str):

    reader = PdfReader(pdf_path)

    extracted_pages = []

    for page_number, page in enumerate(reader.pages, start=1):

        text = page.extract_text() or ""

        extracted_pages.append({
            "page_number": page_number,
            "text": text
        })

    return {
        "total_pages": len(extracted_pages),
        "pages": extracted_pages
    }