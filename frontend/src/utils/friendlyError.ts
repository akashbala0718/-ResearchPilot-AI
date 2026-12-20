import { ApiError } from "../api/client";

export interface FriendlyErrorInfo {
  title: string;
  message: string;
  nextStep: string;
  technicalDetail: string | null;
}

const AUTH_HEADER_RE = /\b(authorization\s*[:=]\s*)[^\r\n,;"']+/gi;
const BEARER_TOKEN_RE = /\b(bearer\s+)[A-Za-z0-9._~+/=-]+/gi;
const GEMINI_KEY_RE = /\bAIza[0-9A-Za-z_-]{20,}\b/g;
const CREDENTIAL_URL_RE = /(https?:\/\/)[^/@\s]+@/gi;
const ABSOLUTE_URL_QUERY_RE = /(https?:\/\/[^\s?#]+)\?[^\s#]*/gi;
const RELATIVE_URL_QUERY_RE = /((?:^|[\s("'])\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)\?[^\s#"')]+/g;
const SENSITIVE_PARAM_RE =
  /((?:^|[?&,\s;])(?:api[_-]?key|access[_-]?token|auth(?:[_-]?token)?|key|token|sig|signature|password|passwd|secret|x-goog-api-key)\s*[:=]\s*)[^\s&"';,)]+/gi;

export function sanitizeTechnicalText(raw: string): string {
  return raw
    .replace(AUTH_HEADER_RE, "$1[REDACTED]")
    .replace(BEARER_TOKEN_RE, "$1[REDACTED]")
    .replace(GEMINI_KEY_RE, "[REDACTED]")
    .replace(CREDENTIAL_URL_RE, "$1[REDACTED]@")
    .replace(ABSOLUTE_URL_QUERY_RE, "$1")
    .replace(RELATIVE_URL_QUERY_RE, "$1")
    .replace(SENSITIVE_PARAM_RE, "$1[REDACTED]")
    .trim();
}

/**
 * Translates backend / network errors into plain-language guidance for Simple Mode
 * while preserving sanitized diagnostic detail for Advanced Mode.
 */
export function toFriendlyError(err: unknown, fallbackMessage?: string): FriendlyErrorInfo {
  if (err instanceof ApiError) {
    const rawDetail = err.detail ? sanitizeTechnicalText(err.detail) : "";
    const statusPrefix = err.status > 0 ? `HTTP ${err.status}` : "Request error";
    const technicalDetail = rawDetail ? `${statusPrefix}: ${rawDetail}` : statusPrefix;

    if (err.detail === "timeout") {
      return {
        title: "This took longer than expected",
        message: "The service did not respond in time.",
        nextStep: "Wait a moment and try again. Larger searches or multi-paper tasks can take longer.",
        technicalDetail,
      };
    }

    if (err.detail === "aborted") {
      return {
        title: "Action cancelled",
        message: "The request was stopped before it finished.",
        nextStep: "You can start it again whenever you are ready.",
        technicalDetail,
      };
    }

    if (err.detail.startsWith("serialization_error")) {
      return {
        title: "Could not send your request",
        message: "Something in the form data could not be prepared.",
        nextStep: "Check your inputs and try submitting again.",
        technicalDetail,
      };
    }

    if (
      err.detail.startsWith("unexpected_content_type") ||
      err.detail.startsWith("invalid_json")
    ) {
      return {
        title: "Unexpected response",
        message: "ResearchPilot received data in a format it could not read.",
        nextStep: "Try again in a moment. If it continues, check that the local service is running properly.",
        technicalDetail,
      };
    }

    if (err.status === 0) {
      return {
        title: "Cannot connect to ResearchPilot",
        message: "The app could not reach the research service.",
        nextStep: "Make sure ResearchPilot is running on your computer, then click Refresh.",
        technicalDetail,
      };
    }

    switch (err.status) {
      case 400:
        return {
          title: "Please check your input",
          message: "The request could not be completed with the information provided.",
          nextStep: "Review what you entered and try again.",
          technicalDetail,
        };
      case 404:
        return {
          title: "Item not found",
          message: "That paper or record is no longer available in your library.",
          nextStep: "Refresh the page to see the latest items in your library.",
          technicalDetail,
        };
      case 409:
        return {
          title: "Library needs an update",
          message: "Your saved papers were processed with a different setup than the current one.",
          nextStep: "Update the affected papers in My Research Library or switch to Advanced Mode for details.",
          technicalDetail,
        };
      case 422:
        return {
          title: "Please double-check what you entered",
          message: "Some information was missing or formatted in a way the system does not accept.",
          nextStep: "Adjust your entry and try again.",
          technicalDetail,
        };
      case 429:
        return {
          title: "Temporary usage limit reached",
          message: "Too many requests were sent in a short time.",
          nextStep: "Wait a short while before trying again.",
          technicalDetail,
        };
      case 502:
        return {
          title: "External source had a problem",
          message: "An outside research or analysis service returned an error.",
          nextStep: "Wait a moment and retry. The issue is usually temporary.",
          technicalDetail,
        };
      case 503:
        return {
          title: "Service temporarily unavailable",
          message: "A required research service is not ready right now.",
          nextStep: "Check that the app is set up and running, then try again.",
          technicalDetail,
        };
      default:
        return {
          title: "Something went wrong",
          message: fallbackMessage || "ResearchPilot could not finish this request.",
          nextStep: "Please try again in a moment.",
          technicalDetail,
        };
    }
  }

  const fallbackDetail =
    err instanceof Error && err.message ? sanitizeTechnicalText(err.message) : null;

  return {
    title: "Something went wrong",
    message: fallbackMessage || "An unexpected error occurred.",
    nextStep: "Please try again.",
    technicalDetail: fallbackDetail,
  };
}
