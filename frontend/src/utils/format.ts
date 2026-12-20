/**
 * Formatting and URL safety helpers for ResearchPilot UI.
 */

export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeDoiUrl(doi: string | null | undefined): string | null {
  if (!doi) return null;
  const trimmed = doi.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return safeExternalUrl(trimmed);
  }
  const cleaned = trimmed.replace(/^doi:\s*/i, "");
  return cleaned ? safeExternalUrl(`https://doi.org/${cleaned}`) : null;
}

const OPENALEX_SHORT_ID_RE = /^W[0-9]+$/;
const OPENALEX_PREFIX = "https://openalex.org/";

export function normalizeOpenAlexId(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const shortId = trimmed.startsWith(OPENALEX_PREFIX)
    ? trimmed.slice(OPENALEX_PREFIX.length)
    : trimmed;
  return OPENALEX_SHORT_ID_RE.test(shortId) ? `${OPENALEX_PREFIX}${shortId}` : null;
}

export function formatAuthors(authors: string[] | undefined, maxShown = 3): string {
  if (!authors || authors.length === 0) return "Unknown authors";
  if (authors.length <= maxShown) return authors.join(", ");
  return `${authors.slice(0, maxShown).join(", ")} +${authors.length - maxShown} more`;
}

export function formatShortPaperId(paperId: string): string {
  const parts = paperId.split("/");
  return parts[parts.length - 1] || paperId;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} s`;
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return `${mins}m ${rem}s`;
}

export function formatScore(score: number): string {
  return score.toFixed(3);
}

export function formatRelativeDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function humanizeLabel(value: string): string {
  return value
    .split("_")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}
