from pathlib import Path
from typing import Literal, Optional

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DEFAULT_ENV_FILE = BACKEND_DIR / ".env"
DEFAULT_PDF_STORAGE_DIR = BACKEND_DIR / "data" / "papers"
DEFAULT_VECTOR_DB_PATH = BACKEND_DIR / "data" / "researchpilot.db"


def resolve_backend_path(value: str | Path) -> Path:
    """Resolve relative paths against backend/ so cwd does not matter.

    If a relative path explicitly begins with ``backend/``, resolve it from
    the repository root instead to avoid duplicating the segment.
    """
    path = Path(value)
    if path.is_absolute():
        return path
    if path.parts and path.parts[0].lower() == "backend":
        return (PROJECT_ROOT / path).resolve()
    return (BACKEND_DIR / path).resolve()


class Settings(BaseSettings):
    # Existing discovery configuration (repr=False prevents accidental secret logging)
    OPENALEX_API_KEY: str = Field(default="", repr=False)

    # Embedding provider configuration (Phase 1)
    GEMINI_API_KEY: Optional[str] = Field(default=None, repr=False)
    EMBEDDING_MODEL: str = "gemini-embedding-001"
    EMBEDDING_DIMENSIONS: int = Field(default=768, ge=128, le=3072)
    EMBEDDING_BATCH_SIZE: int = Field(default=32, ge=1, le=100)
    EMBEDDING_MAX_RETRIES: int = Field(default=2, ge=0, le=5)
    EMBEDDING_TIMEOUT_SECONDS: float = Field(default=30.0, gt=0)
    EMBEDDING_NORMALIZE: bool = True

    # Storage & retrieval configuration (Phase 1)
    PDF_STORAGE_DIR: Path = DEFAULT_PDF_STORAGE_DIR
    VECTOR_STORE_BACKEND: Literal["sqlite", "postgres"] = "sqlite"
    VECTOR_DB_PATH: Path = DEFAULT_VECTOR_DB_PATH
    DATABASE_URL: Optional[str] = Field(default=None, repr=False)
    DEFAULT_TOP_K: int = Field(default=5, ge=1, le=50)

    # LLM & RAG configuration (Phase 2)
    LLM_MODEL: str = "gemini-3.5-flash-lite"
    LLM_MAX_RETRIES: int = Field(default=2, ge=0, le=5)
    LLM_TIMEOUT_SECONDS: float = Field(default=45.0, gt=0)
    LLM_MAX_OUTPUT_TOKENS: int = Field(default=1024, ge=128, le=4096)
    LLM_TEMPERATURE: float = Field(default=0.1, ge=0.0, le=2.0)
    # Experimental heuristic threshold — calibrate during evaluation
    RAG_MIN_RELEVANCE_SCORE: float = Field(default=0.55, ge=-1.0, le=1.0)
    RAG_MAX_EVIDENCE_CHARS: int = Field(default=12000, ge=500, le=100000)

    # Claim verification & contradiction analysis configuration (Phase 3)
    VERIFY_MAX_CLAIMS: int = Field(default=6, ge=1, le=12)
    VERIFY_PER_CLAIM_TOP_K: int = Field(default=4, ge=1, le=10)
    VERIFY_MIN_RELEVANCE_SCORE: float = Field(default=0.55, ge=-1.0, le=1.0)
    VERIFY_MAX_EVIDENCE_CHARS: int = Field(default=16000, ge=1000, le=100000)
    VERIFY_MAX_OUTPUT_TOKENS: int = Field(default=4096, ge=512, le=8192)

    # Cross-paper contradiction, research gaps & workflow configuration (Phase 4)
    CONTRADICTION_MAX_PASSAGES: int = Field(default=8, ge=2, le=16)
    CONTRADICTION_MAX_PAIRS: int = Field(default=5, ge=1, le=10)
    CONTRADICTION_MIN_RELEVANCE_SCORE: float = Field(default=0.50, ge=-1.0, le=1.0)
    GAPS_MAX_PASSAGES: int = Field(default=12, ge=2, le=20)
    GAPS_MAX_COUNT: int = Field(default=6, ge=1, le=10)
    GAPS_MIN_RELEVANCE_SCORE: float = Field(default=0.45, ge=-1.0, le=1.0)
    ANALYSIS_MAX_EVIDENCE_CHARS: int = Field(default=16000, ge=1000, le=100000)
    ANALYSIS_MAX_OUTPUT_TOKENS: int = Field(default=4096, ge=512, le=8192)
    WORKFLOW_MAX_PAPERS: int = Field(default=3, ge=1, le=5)
    WORKFLOW_MAX_STAGE_RETRIES: int = Field(default=1, ge=0, le=2)
    WORKFLOW_TIMEOUT_SECONDS: float = Field(default=120.0, gt=0)

    # CORS configuration (Phase 5 Stage 1)
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"

    @property
    def allowed_origins_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.ALLOWED_ORIGINS.split(",")
            if origin.strip() and origin.strip() != "*"
        ]

    @field_validator("PDF_STORAGE_DIR", "VECTOR_DB_PATH", mode="before")
    @classmethod
    def _resolve_paths(cls, value: str | Path) -> Path:
        return resolve_backend_path(value)

    model_config = SettingsConfigDict(
        env_file=DEFAULT_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
