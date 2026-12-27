from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .providers import providers
from .supabase import load
from .workspace import router

app = FastAPI(title="BLACKBOX")
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["localhost", "127.0.0.1", "testserver", "[::1]"],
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
