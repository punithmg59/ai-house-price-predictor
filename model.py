"""
House Price Prediction Model
Uses Linear Regression with proper train/test split, evaluation, and model persistence.
"""

import numpy as np
import pickle
import os
import logging
from typing import Optional
from sklearn.linear_model import LinearRegression
from sklearn.model_selection import train_test_split, cross_val_score
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.pipeline import Pipeline

# ── Logging ────────────────────────────────────────────────────────────────────
logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
log = logging.getLogger(__name__)

# ── Constants ──────────────────────────────────────────────────────────────────
MODEL_PATH = "house_model.pkl"
FEATURE_NAMES = ["area_sqft", "bedrooms"]
RANDOM_STATE = 42
# Bump when X/y change so ensure_default_model retrains instead of loading stale weights.
DATASET_REVISION = 2

# ── Dataset ────────────────────────────────────────────────────────────────────
# Format: [area_sqft, bedrooms]
X = np.array([
    [1000, 2],
    [1500, 3],
    [2000, 4],
    [1200, 2],
    [1800, 3],
    [2500, 5],
    [900,  1],
    [1300, 3],
    [1700, 3],
    [2200, 4],
])
# Target: total price in thousands of rupees (K INR). Example: 5000 → ₹50,00,000 → 50 lakhs.
y = np.array([5000, 7500, 10000, 6000, 9000, 13000, 4000, 6500, 8500, 11000])


def _revision_path(model_path: str) -> str:
    return model_path + ".revision"


def _saved_revision(model_path: str) -> Optional[int]:
    rp = _revision_path(model_path)
    if not os.path.isfile(rp):
        return None
    try:
        return int(open(rp, encoding="ascii").read().strip())
    except (ValueError, OSError):
        return None


def _write_revision(model_path: str, revision: int) -> None:
    with open(_revision_path(model_path), "w", encoding="ascii") as f:
        f.write(str(revision))


# ── Input Validation ───────────────────────────────────────────────────────────
def validate_data(X: np.ndarray, y: np.ndarray) -> None:
    """Raise ValueError if data looks wrong."""
    if X.shape[0] != y.shape[0]:
        raise ValueError(f"X has {X.shape[0]} rows but y has {y.shape[0]} rows.")
    if X.shape[0] < 5:
        raise ValueError("Need at least 5 samples to train reliably.")
    if np.any(X <= 0):
        raise ValueError("All feature values (area, bedrooms) must be positive.")
    if np.any(y <= 0):
        raise ValueError("All target prices must be positive.")


# ── Prediction Helper ──────────────────────────────────────────────────────────
def predict_price(pipeline: Pipeline, area: float, bedrooms: int) -> float:
    """Return predicted price in thousands of rupees (K INR) for a single house."""
    if area <= 0 or bedrooms <= 0:
        raise ValueError("Area and bedrooms must be positive.")
    features = np.array([[area, bedrooms]])
    return float(pipeline.predict(features)[0])


def _build_pipeline() -> Pipeline:
    return Pipeline([
        ("scaler", StandardScaler()),
        ("model",  LinearRegression()),
    ])


def ensure_default_model(path: str = MODEL_PATH) -> None:
    """
    Train and save if the model file is missing or DATASET_REVISION changed.
    """
    if os.path.isfile(path) and _saved_revision(path) == DATASET_REVISION:
        return
    validate_data(X, y)
    pipeline = _build_pipeline()
    pipeline.fit(X, y)
    with open(path, "wb") as f:
        pickle.dump(pipeline, f)
    _write_revision(path, DATASET_REVISION)
    log.info(
        "Trained default model on %d samples → '%s' (revision %s, target = K INR).",
        len(y),
        path,
        DATASET_REVISION,
    )


# ── Main ───────────────────────────────────────────────────────────────────────
def main() -> None:
    # 1. Validate
    validate_data(X, y)
    log.info("Data validation passed — %d samples, %d features.", *X.shape)

    # 2. Train / test split
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=RANDOM_STATE
    )

    # 3. Build pipeline (scaling + regression)
    pipeline = _build_pipeline()
    pipeline.fit(X_train, y_train)

    # 4. Evaluate on held-out test set
    y_pred = pipeline.predict(X_test)
    mae  = mean_absolute_error(y_test, y_pred)
    rmse = np.sqrt(mean_squared_error(y_test, y_pred))
    r2   = r2_score(y_test, y_pred)

    log.info("── Test-set metrics (target = thousands ₹) ─")
    log.info("  MAE  : %.2f K INR", mae)
    log.info("  RMSE : %.2f K INR", rmse)
    log.info("  R²   : %.4f", r2)

    # 5. Cross-validation (5-fold) for a more robust score
    cv_scores = cross_val_score(pipeline, X, y, cv=5, scoring="r2")
    log.info("── 5-fold CV R² ──────────────────────")
    log.info("  Scores : %s", np.round(cv_scores, 4))
    log.info("  Mean   : %.4f ± %.4f", cv_scores.mean(), cv_scores.std())

    # 6. Save model
    with open(MODEL_PATH, "wb") as f:
        pickle.dump(pipeline, f)
    _write_revision(MODEL_PATH, DATASET_REVISION)
    log.info("Model saved to '%s'.", MODEL_PATH)

    # 7. Reload and do a quick sanity-check prediction
    with open(MODEL_PATH, "rb") as f:
        loaded_pipeline = pickle.load(f)

    sample_k = predict_price(loaded_pipeline, area=1600, bedrooms=3)
    log.info("── Sample prediction ─────────────────")
    log.info(
        "  1600 sqft / 3 BHK → %.2f K INR (≈ %.2f lakhs)",
        sample_k,
        sample_k / 100.0,
    )


if __name__ == "__main__":
    main()