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
