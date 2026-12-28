import os

from fastapi import FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .providers import providers
from .supabase import DatabaseSettings, load
from .workspace import router

app = FastAPI(title="BLACKBOX")
hosts = ["localhost", "127.0.0.1", "testserver", "[::1]"]
if os.getenv("VERCEL"):
    hosts.extend(
        [
            "*.vercel.app",
            *filter(
                None,
                (os.getenv("VERCEL_URL"), os.getenv("VERCEL_PROJECT_PRODUCTION_URL")),
            ),
        ]
    )
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=hosts,
)
app.include_router(router)


def connected():
    try:
        load()
        return True
    except HTTPException:
        return False


@app.get("/api/health")
def health():
    if not connected():
        return JSONResponse({"status": "database unavailable"}, status_code=503)
    return {"status": "ok"}


@app.get("/api/runtime")
def runtime():
    return {
        "database": connected(),
        "model_configured": any(p["configured"] for p in providers()),
    }


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc):
    # Never echo raw input, which may contain a provider credential.
    return JSONResponse(
        {"detail": "Check the required fields and use distinct skills."},
        status_code=422,
    )


@app.get("/api/auth-config")
def auth_config():
    settings = DatabaseSettings()
    public = settings.supabase_publishable_key.get_secret_value()
    if not public.startswith("sb_publishable_"):
        raise HTTPException(503, "Set the Supabase publishable key.")
    return {"url": settings.supabase_url, "key": public}
