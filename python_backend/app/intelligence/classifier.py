"""scikit-learn RandomForestClassifier loader and inference wrapper."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any, Dict, List

import joblib
import pandas as pd

from ml.dataset import ENVIRONMENTAL_CLASSES, FEATURE_ORDER
from ml.train import DEFAULT_MODEL_PATH, train_model

NOMINAL_DEFAULTS: Dict[str, float] = {
    "temperature": 23.5,
    "humidity": 50.0,
    "gas_level": 480.0,
    "air_quality": 420.0,
    "motion": 0.0,
    "light_level": 1.0,
    "sound_level": 0.0,
}


class SklearnEnvironmentalClassifier:
    """Loads persisted scikit-learn RandomForest model (auto-training synthetic baseline if missing)."""

    def __init__(self, model_path: Path = DEFAULT_MODEL_PATH) -> None:
        self.model_path = model_path
        if not self.model_path.exists():
            train_model(output_dir=self.model_path.parent)
        artifact = joblib.load(self.model_path)
        self.model = artifact["model"]
        self.classes: List[str] = artifact.get("classes", ENVIRONMENTAL_CLASSES)
        self.feature_order: List[str] = artifact.get("feature_order", FEATURE_ORDER)
        self.model_version: str = artifact.get("model_version", "rf-env-v1.0-sklearn-synth")
        self.metrics: Dict[str, Any] = artifact["metrics"]

    def encode(self, reading: Dict[str, Any]) -> tuple[pd.DataFrame, Dict[str, float], List[str]]:
        unavailable: List[str] = []
        feature_map: Dict[str, float] = {}
        for key in self.feature_order:
            val = reading.get(key)
            status = reading["sensor_status"].get(key, "MISSING")
            if val is None or status in ("DISCONNECTED", "MISSING", "INVALID"):
                unavailable.append(key)
                feature_map[key] = NOMINAL_DEFAULTS[key]
            elif isinstance(val, bool):
                feature_map[key] = 1.0 if val else 0.0
            else:
                feature_map[key] = float(val)

        return pd.DataFrame([feature_map], columns=self.feature_order), feature_map, unavailable

    def predict(
        self,
        reading: Dict[str, Any],
        health_records: List[Dict[str, Any]],
    ) -> tuple[Dict[str, Any], pd.DataFrame]:
        df_row, feature_map, unavailable = self.encode(reading)
        probs = self.model.predict_proba(df_row)[0]

        prob_items = sorted(
            [
                {"label": self.classes[i], "probability": round(float(probs[i]), 4)}
                for i in range(len(self.classes))
            ],
            key=lambda x: x["probability"],
            reverse=True,
        )

        predicted_class = prob_items[0]["label"]
        confidence = prob_items[0]["probability"]

        degraded = [
            h["sensor_key"]
            for h in health_records
            if h["health_status"] in ("FAULTY", "DISCONNECTED", "DEGRADED")
        ]
        faulty_count = sum(
            1 for h in health_records if h["health_status"] in ("FAULTY", "DISCONNECTED")
        )

        # Safety guard: never mask a faulty/disconnected sensor as confident NORMAL
        if faulty_count >= 1 and predicted_class == "NORMAL":
            predicted_class = "SENSOR_ANOMALY"
            anomaly_prob = next((p["probability"] for p in prob_items if p["label"] == "SENSOR_ANOMALY"), 0.55)
            confidence = round(max(0.55, anomaly_prob), 4)

        prediction = {
            "id": f"pred-{uuid.uuid4().hex[:10]}",
            "device_id": reading["device_id"],
            "telemetry_id": reading["id"],
            "model_name": "Random Forest Environmental Classifier (scikit-learn)",
            "model_version": self.model_version,
            "timestamp": reading["timestamp"],
            "predicted_class": predicted_class,
            "confidence": round(float(confidence), 4),
            "probabilities": prob_items,
            "input_features": feature_map,
            "unavailable_sensors": unavailable,
            "degraded_sensors": degraded,
            "metrics_basis": "synthetic_validation",
        }
        return prediction, df_row
