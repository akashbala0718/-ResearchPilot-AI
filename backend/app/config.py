from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    OPENALEX_API_KEY: str

    model_config = SettingsConfigDict(
        env_file="backend/.env",
        env_file_encoding="utf-8"
    )


settings = Settings()