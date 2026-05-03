"""
House Price Prediction API
FastAPI backend with proper validation, error handling, logging, and health checks.
"""

import logging
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

import numpy as np
import pickle

from model import ensure_default_model
from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

# ── Logging ────────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
log = logging.getLogger(__name__)

# ── Constants ──────────────────────────────────────────────────────────────────
MODEL_PATH = os.getenv("MODEL_PATH", "house_model.pkl")
APP_VERSION = "1.1.0"
_UI_BUILD = Path(__file__).resolve().parent / "house-price-ui" / "build"
_UI_INDEX = _UI_BUILD / "index.html"


# ── Lifespan (replaces deprecated @app.on_event) ──────────────────────────────
ml_model: dict = {}

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load model on startup, clean up on shutdown."""
    log.info("Loading model from '%s'...", MODEL_PATH)
    ensure_default_model(MODEL_PATH)
    with open(MODEL_PATH, "rb") as f:
        ml_model["pipeline"] = pickle.load(f)
    log.info("Model loaded successfully.")
    if _UI_INDEX.is_file():
        log.info("Serving React SPA from '%s'", _UI_BUILD)
    else:
        log.warning(
            "React build missing (%s). Run: cd house-price-ui && npm run build",
            _UI_INDEX,
        )
    yield
    ml_model.clear()
    log.info("Model unloaded. Shutting down.")


# ── App ────────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="House Price Predictor",
    description=(
        "Predicts total price in thousands of Indian rupees (K INR, each K = ₹1,000); "
        "also returns lakhs (1 lakh = 100 K = ₹1,00,000)."
    ),
    version=APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # tighten in production
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Request Logging Middleware ─────────────────────────────────────────────────
@app.middleware("http")
async def log_requests(request: Request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = (time.perf_counter() - start) * 1000
    log.info("%s %s → %d  (%.1f ms)", request.method, request.url.path,
             response.status_code, duration_ms)
    return response


# ── Schemas ────────────────────────────────────────────────────────────────────
class HouseInput(BaseModel):
    area: Annotated[float, Field(gt=0, le=50_000,
                                 description="Built-up area in square feet.")]
    bedrooms: Annotated[int,  Field(ge=1, le=20,
                                   description="Number of bedrooms (BHK).")]

    @field_validator("area")
    @classmethod
    def area_reasonable(cls, v: float) -> float:
        if v < 100:
            raise ValueError("Area seems too small — minimum is 100 sqft.")
        return round(v, 2)

    model_config = {
        "json_schema_extra": {
            "examples": [{"area": 1500, "bedrooms": 3}]
        }
    }


class PredictionResponse(BaseModel):
    price_thousands: float = Field(
        description="Predicted total price in thousands of rupees (× ₹1,000)."
    )
    price_lakhs: float = Field(
        description="Same prediction in lakhs (thousands ÷ 100; 1 lakh = ₹1,00,000)."
    )
    area: float
    bedrooms: int
    model_version: str


class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    version: str


# ── Routes ─────────────────────────────────────────────────────────────────────
@app.get("/health", response_model=HealthResponse, tags=["Infra"])
def health_check():
    """Liveness + readiness probe."""
    return HealthResponse(
        status="ok",
        model_loaded="pipeline" in ml_model,
        version=APP_VERSION,
    )


@app.post(
    "/predict",
    response_model=PredictionResponse,
    status_code=status.HTTP_200_OK,
    tags=["Prediction"],
    summary="Predict house price",
)
def predict(data: HouseInput):
    """
    Returns predicted price in **K INR** (thousands of rupees) and **lakhs**
    for the same estimate (lakhs = K ÷ 100).
    """
    if "pipeline" not in ml_model:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Model is not loaded. Please try again shortly.",
        )

    try:
        features = np.array([[data.area, data.bedrooms]])
        raw_k = float(ml_model["pipeline"].predict(features)[0])
    except Exception as exc:
        log.exception("Prediction failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Prediction failed due to an internal error.",
        ) from exc

    price_thousands = round(max(raw_k, 0.0), 2)
    price_lakhs = round(price_thousands / 100.0, 2)
    log.info(
        "Predicted %.2f K INR (≈ %.2f lakhs) for area=%.0f sqft, bedrooms=%d",
        price_thousands,
        price_lakhs,
        data.area,
        data.bedrooms,
    )

    return PredictionResponse(
        price_thousands=price_thousands,
        price_lakhs=price_lakhs,
        area=data.area,
        bedrooms=data.bedrooms,
        model_version=APP_VERSION,
    )


# ── Global Exception Handler ───────────────────────────────────────────────────
@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    log.exception("Unhandled error on %s: %s", request.url.path, exc)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={"detail": "An unexpected error occurred."},
    )


# ── React SPA (optional; enables one ngrok URL for UI + API) ─────────────────
if _UI_INDEX.is_file():
    app.mount(
        "/",
        StaticFiles(directory=str(_UI_BUILD), html=True),
        name="ui",
    )