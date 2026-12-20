import { BookOpen, ExternalLink, FileText } from "lucide-react";
import { normalizeDoiUrl, safeExternalUrl } from "../../utils/format";

interface PaperLinksProps {
  doi?: string | null;
  landingPageUrl?: string | null;
  pdfUrl?: string | null;
  pdfLabel?: string;
  className?: string;
}

export function PaperLinks({
  doi,
  landingPageUrl,
  pdfUrl,
  pdfLabel = "PDF",
  className = "",
}: PaperLinksProps) {
  const safeDoi = normalizeDoiUrl(doi);
  const safeLanding = safeExternalUrl(landingPageUrl);
  const safePdf = safeExternalUrl(pdfUrl);

  if (!safeDoi && !safeLanding && !safePdf) {
    return <span className="text-xs italic text-ink-muted">No external links available</span>;
  }

  return (
    <div className={`flex flex-wrap items-center gap-3 text-xs ${className}`}>
      {safeDoi && (
        <a
          href={safeDoi}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-indigo-brand hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          DOI
        </a>
      )}
      {safeLanding && (
        <a
          href={safeLanding}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-indigo-brand hover:underline"
        >
          <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Source
        </a>
      )}
      {safePdf && (
        <a
          href={safePdf}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-teal-verified hover:underline"
        >
          <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {pdfLabel}
        </a>
      )}
    </div>
  );
}
