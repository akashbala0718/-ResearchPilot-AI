/**
 * Typed HTTP client for the ResearchPilot FastAPI backend.
 * Zero secrets or API keys live in frontend code.
 */

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;
  readonly retryable: boolean;

  constructor(status: number, detail: string, userMessage: string, retryable = false) {
    super(userMessage);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.retryable = retryable;
  }
}

export function getApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL;
  if (envUrl && typeof envUrl === "string" && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, "");
  }
  // Local dev default: Vite proxy /api -> http://127.0.0.1:8000
  return "/api";
}

function mapStatusToMessage(status: number, detail: string): { message: string; retryable: boolean } {
  switch (status) {
    case 400:
      return { message: detail || "The request could not be processed.", retryable: false };
    case 404:
      return { message: detail || "The requested record was not found.", retryable: false };
    case 409:
      return {
        message:
          detail ||
          "Vector index mismatch detected. Re-index the corpus with the active embedding model.",
        retryable: false,
      };
    case 422:
      return {
        message: detail || "Please check the input fields and try again.",
        retryable: false,
      };
    case 429:
      return {
        message:
          "API quota or rate limit reached. Wait briefly before retrying (free-tier limits apply).",
        retryable: true,
      };
    case 500:
      return {
        message: detail || "The backend encountered an internal or storage error.",
        retryable: true,
      };
    case 502:
      return {
        message: detail || "An upstream research provider (OpenAlex or Gemini) failed.",
        retryable: true,
      };
    case 503:
      return {
        message: detail || "The backend or a required provider is not configured or unavailable.",
        retryable: true,
      };
    default:
      return {
        message: detail || `Unexpected error (HTTP ${status}).`,
        retryable: status >= 500,
      };
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | undefined | null>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

const JSON_CONTENT_TYPE_RE = /^application\/(?:[a-z0-9.+-]+\+)?json\b/i;

function normalizeFetchError(err: unknown, controller: AbortController): ApiError {
  if (err instanceof ApiError) {
    return err;
  }
  if (controller.signal.aborted) {
    if (controller.signal.reason === "timeout") {
      return new ApiError(
        0,
        "timeout",
        "Request timed out waiting for the backend. Long investigations may exceed the timeout on free-tier quota.",
        true,
      );
    }
    return new ApiError(0, "aborted", "Request was cancelled.", false);
  }
  if (err instanceof DOMException && err.name === "AbortError") {
    return new ApiError(0, "aborted", "Request was cancelled.", false);
  }
  return new ApiError(
    0,
    err instanceof Error ? err.message : "network_error",
    "Cannot reach the ResearchPilot backend. Make sure the FastAPI server is running on port 8000.",
    true,
  );
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, timeoutMs = 45000, signal } = options;

  let serializedBody: string | undefined;
  if (body !== undefined) {
    try {
      const encoded = JSON.stringify(body);
      if (encoded === undefined) {
        throw new TypeError("Request body cannot be serialized to JSON.");
      }
      serializedBody = encoded;
    } catch (err) {
      throw new ApiError(
        0,
        err instanceof Error ? `serialization_error: ${err.message}` : "serialization_error",
        "Failed to serialize the request payload as JSON.",
        false,
      );
    }
  }

  const base = getApiBaseUrl();
  const urlPath = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  const params = new URLSearchParams();
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && String(value).length > 0) {
        params.set(key, String(value));
      }
    }
  }
  const fullUrl = params.toString() ? `${urlPath}?${params.toString()}` : urlPath;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort("timeout"), timeoutMs);

  const onExternalAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      window.clearTimeout(timer);
      throw new ApiError(0, "aborted", "Request was cancelled.", false);
    }
    signal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    let response: Response;
    try {
      response = await fetch(fullUrl, {
        method,
        headers: {
          Accept: "application/json",
          ...(serializedBody !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: serializedBody,
        signal: controller.signal,
      });
    } catch (err) {
      throw normalizeFetchError(err, controller);
    }

    const contentType = response.headers.get("content-type") || "";
    const isJson = JSON_CONTENT_TYPE_RE.test(contentType.trim());

    let rawText = "";
    if (isJson) {
      try {
        rawText = await response.text();
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          throw normalizeFetchError(err, controller);
        }
        if (response.ok) {
          throw new ApiError(
            response.status,
            err instanceof Error ? `invalid_json: ${err.message}` : "invalid_json",
            "The backend returned an invalid JSON response.",
            false,
          );
        }
        // Preserve HTTP error mapping when an error response body cannot be read.
        rawText = "";
      }
    }

    let payload: unknown = null;
    let jsonParseError: string | null = null;
    if (isJson) {
      if (!rawText.trim()) {
        jsonParseError = "empty_json_body";
      } else {
        try {
          payload = JSON.parse(rawText);
        } catch (err) {
          jsonParseError = err instanceof Error ? err.message : "invalid_json";
        }
      }
    }

    if (!response.ok) {
      let detail = "";
      if (payload && typeof payload === "object" && "detail" in payload) {
        const rawDetail = (payload as { detail: unknown }).detail;
        if (typeof rawDetail === "string") {
          detail = rawDetail;
        } else if (Array.isArray(rawDetail)) {
          detail = rawDetail
            .map((item) =>
              item && typeof item === "object" && "msg" in item
                ? String((item as { msg: unknown }).msg)
                : String(item),
            )
            .join("; ");
        }
      }
      const mapped = mapStatusToMessage(response.status, detail);
      throw new ApiError(response.status, detail, mapped.message, mapped.retryable);
    }

    if (!isJson) {
      const mediaType = contentType.split(";")[0].trim() || "missing content-type";
      throw new ApiError(
        response.status,
        `unexpected_content_type: ${mediaType}`,
        `The backend returned an unexpected non-JSON response (${mediaType}).`,
        false,
      );
    }

    if (jsonParseError !== null) {
      throw new ApiError(
        response.status,
        `invalid_json: ${jsonParseError}`,
        "The backend returned an invalid JSON response.",
        false,
      );
    }

    return payload as T;
  } finally {
    window.clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}
