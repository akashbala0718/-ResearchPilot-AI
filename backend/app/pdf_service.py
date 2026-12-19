import asyncio
import ipaddress
import re
import socket
from pathlib import Path
from urllib.parse import urljoin, urlparse

import httpx
from pypdf import PdfReader

from app.config import settings


PDF_STORAGE_DIR = settings.PDF_STORAGE_DIR
MAX_PDF_SIZE = 30 * 1024 * 1024  # 30 MB
MAX_REDIRECTS = 5
_REDIRECT_STATUS_CODES = {301, 302, 303, 307, 308}


def _is_disallowed_ip(ip: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    """Return True if an IP address is non-global (private, loopback, link-local, CGNAT, etc.)."""
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        if _is_disallowed_ip(ip.ipv4_mapped):
            return True
    return (
        not ip.is_global
        or ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_reserved
        or ip.is_multicast
        or ip.is_unspecified
    )


def _validate_https_pdf_url(pdf_url: str) -> tuple[str, int, bool]:
    """Validate URL syntax, HTTPS scheme, credentials, localhost, and literal IPs.

    Returns (normalized_host, port, is_literal_ip).
    """
    parsed_url = urlparse(pdf_url)

    if parsed_url.scheme != "https" or not parsed_url.hostname:
        raise ValueError("Only valid HTTPS PDF URLs are allowed.")

    if parsed_url.username is not None or parsed_url.password is not None:
        raise ValueError("PDF URLs must not contain embedded credentials.")

    port = parsed_url.port or 443
    host = parsed_url.hostname.strip().lower()
    if host == "localhost" or host.endswith(".localhost"):
        raise ValueError("Localhost PDF URLs are not allowed.")

    # Strip IPv6 zone ID if present (e.g., fe80::1%eth0) before parsing.
    ip_candidate = host.split("%", 1)[0]
    try:
        ip = ipaddress.ip_address(ip_candidate)
    except ValueError:
        return host, port, False

    if _is_disallowed_ip(ip):
        raise ValueError("Private or non-public IP PDF URLs are not allowed.")

    return host, port, True


def _validate_hostname_dns(host: str, port: int) -> None:
    """Resolve IPv4/IPv6 addresses for host and reject if any resolved address is non-public.

    SECURITY NOTE (TOCTOU / DNS rebinding):
    httpx resolves DNS independently when opening the connection. This pre-flight
    check blocks static hostnames pointing to non-public IPs, but does NOT fully
    prevent DNS rebinding attacks without pinned-IP connections or egress firewall rules.
    """
    try:
        addr_info = socket.getaddrinfo(
            host,
            port,
            family=socket.AF_UNSPEC,
            type=socket.SOCK_STREAM,
        )
    except (socket.gaierror, UnicodeError, OSError):
        raise ValueError(f"Unable to resolve PDF hostname '{host}'.") from None

    if not addr_info:
        raise ValueError(f"PDF hostname '{host}' did not resolve to any address.")

    for entry in addr_info:
        sockaddr = entry[4]
        raw_ip = str(sockaddr[0]).split("%", 1)[0]
        try:
            resolved_ip = ipaddress.ip_address(raw_ip)
        except ValueError:
            raise ValueError(
                f"PDF hostname '{host}' resolved to an invalid IP address."
            ) from None

        if _is_disallowed_ip(resolved_ip):
            raise ValueError(
                "PDF hostname resolves to a private or non-public IP address."
            )


async def _validate_and_resolve_pdf_url(pdf_url: str) -> None:
    """Validate URL constraints and verify hostname DNS resolution (IPv4 & IPv6)."""
    host, port, is_literal_ip = _validate_https_pdf_url(pdf_url)
    if not is_literal_ip:
        await asyncio.to_thread(_validate_hostname_dns, host, port)


async def download_pdf(pdf_url: str, paper_id: str):

    await _validate_and_resolve_pdf_url(pdf_url)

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
            follow_redirects=False
        ) as client:

            current_url = pdf_url
            for redirect_count in range(MAX_REDIRECTS + 1):
                async with client.stream("GET", current_url) as response:
                    status_code = getattr(response, "status_code", 200)
                    headers = getattr(response, "headers", None) or {}
                    location = headers.get("location")

                    if status_code in _REDIRECT_STATUS_CODES:
                        if not location:
                            raise ValueError("Redirect response is missing a Location header.")
                        if redirect_count >= MAX_REDIRECTS:
                            raise ValueError("Too many redirects while downloading PDF.")
                        next_url = urljoin(current_url, location)
                        await _validate_and_resolve_pdf_url(next_url)
                        current_url = next_url
                        continue

                    response.raise_for_status()

                    total_size = 0
                    header_buf = bytearray()
                    header_checked = False

                    with open(temporary_path, "wb") as file:

                        async for chunk in response.aiter_bytes():

                            total_size += len(chunk)

                            if total_size > MAX_PDF_SIZE:
                                raise ValueError(
                                    "PDF exceeds the 30 MB size limit."
                                )

                            if not header_checked:
                                header_buf.extend(chunk)
                                if len(header_buf) >= 5:
                                    if not bytes(header_buf).startswith(b"%PDF-"):
                                        raise ValueError(
                                            "The downloaded file is not a valid PDF."
                                        )
                                    header_checked = True

                            file.write(chunk)

                    if total_size == 0:
                        raise ValueError("The downloaded file is empty.")

                    if not header_checked:
                        raise ValueError(
                            "The downloaded file is not a valid PDF."
                        )

                    break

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
