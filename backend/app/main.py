from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.routes import account, trades

app = FastAPI(
    title="VikaTrade API",
    description="P&L Performance Dashboard Backend",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["*"],
)

app.include_router(account.router)
app.include_router(trades.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "environment": settings.environment,
        "is_production": settings.is_production,
    }
