import psycopg
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from .providers import providers
from .workspace import router


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    postgres_password: SecretStr
    postgres_port: int = 55432
    ai_model: str = ""
    openai_api_key: SecretStr = SecretStr("")


app = FastAPI(title="BLACKBOX")
app.include_router(router)


@app.get("/api/health")
def health():
    settings = Settings()
    try:
        with psycopg.connect(
            host="127.0.0.1",
            port=settings.postgres_port,
            dbname="blackbox",
            user="blackbox",
            password=settings.postgres_password.get_secret_value(),
            connect_timeout=3,
        ) as conn:
            conn.execute("SELECT 1")
    except psycopg.Error:
        return JSONResponse({"status": "database unavailable"}, status_code=503)
    return {"status": "ok"}


@app.get("/api/runtime")
def runtime():
    settings = Settings()
    configured = any(p["configured"] for p in providers()) or bool(
        settings.ai_model.strip() and settings.openai_api_key.get_secret_value().strip()
    )
    return {
        "database": isinstance(health(), dict),
        "model_configured": configured,
    }
