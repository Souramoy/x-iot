"""Real SHAP TreeExplainer wrapper for scikit-learn RandomForestClassifier."""

from __future__ import annotations

import uuid
from typing import Any, Dict, List

import numpy as np
import pandas as pd
import shap

from app.config import SENSOR_METADATA
from app.intelligence.classifier import SklearnEnvironmentalClassifier


class RealTreeShapExplainer:
    """Computes genuine TreeSHAP feature contributions using the Python ``shap`` library."""

    def __init__(self, classifier: SklearnEnvironmentalClassifier) -> None:
        self.classifier = classifier
        self.explainer = shap.TreeExplainer(classifier.model)

    def explain(
        self,
        reading: Dict[str, Any],
        prediction: Dict[str, Any],
        df_row: pd.DataFrame,
        health_records: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        target_class = prediction["predicted_class"]
        class_idx = self.classifier.classes.index(target_class)

        shap_values = self.explainer.shap_values(df_row)
        expected_vals = self.explainer.expected_value

        # Support both older shap (list per class) and shap >=0.45 (3D ndarray: n_samples x n_features x n_classes)
        if isinstance(shap_values, list):
            contrib_vec = np.asarray(shap_values[class_idx][0], dtype=float)
        else:
            arr = np.asarray(shap_values, dtype=float)
            contrib_vec = arr[0, :, class_idx] if arr.ndim == 3 else arr[0]

        base_value = float(np.asarray(expected_vals, dtype=float).ravel()[class_idx])
        health_by_key = {h["sensor_key"]: h["health_status"] for h in health_records}

        contributions = []
        for idx, key in enumerate(self.classifier.feature_order):
            val = round(float(contrib_vec[idx]), 4)
            direction = "positive" if val > 0.002 else ("negative" if val < -0.002 else "neutral")
            contributions.append(
                {
                    "feature": key,
                    "label": SENSOR_METADATA[key]["label"],
                    "value": reading.get(key),
                    "raw_encoded_value": prediction["input_features"][key],
                    "contribution": val,
                    "abs_contribution": round(abs(val), 4),
                    "direction": direction,
                    "sensor_health": health_by_key.get(key, "UNKNOWN"),
                }
            )
        contributions.sort(key=lambda c: c["abs_contribution"], reverse=True)

        predicted_prob = next(
            (p["probability"] for p in prediction["probabilities"] if p["label"] == target_class),
            prediction["confidence"],
        )
        reconstructed = round(base_value + float(np.sum(contrib_vec)), 4)

        caveats = [
            f"{SENSOR_METADATA[h['sensor_key']]['label']} is {h['health_status']} "
            f"({h['detected_fault'] or 'integrity warning'}, reliability {h['reliability_score']}/100). "
            "Treat its model influence with caution."
            for h in health_records
            if h["health_status"] in ("FAULTY", "DISCONNECTED", "STALE")
        ]

        positives = [c for c in contributions if c["contribution"] > 0.015][:2]
        negatives = [c for c in contributions if c["contribution"] < -0.015][:1]

        if len(positives) >= 2:
            text = (
                f"{positives[0]['label']} ({positives[0]['contribution']:+.3f}) and "
                f"{positives[1]['label']} ({positives[1]['contribution']:+.3f}) contributed most strongly "
                f"toward the {target_class} prediction (via shap.TreeExplainer)."
            )
        elif len(positives) == 1:
            text = (
                f"{positives[0]['label']} ({positives[0]['contribution']:+.3f}) contributed most strongly "
                f"toward the {target_class} prediction (via shap.TreeExplainer)."
            )
        else:
            text = (
                f"No single feature dominated; the combined profile aligned with {target_class} "
                f"(model probability {predicted_prob * 100:.1f}%)."
            )
        if negatives:
            text += f" {negatives[0]['label']} ({negatives[0]['contribution']:+.3f}) pushed against this class."
        if caveats:
            text += f" Caution: {len(caveats)} sensor channel(s) had health warnings during this inference."

        return {
            "id": f"shap-{uuid.uuid4().hex[:10]}",
            "prediction_id": prediction["id"],
            "telemetry_id": reading["id"],
            "timestamp": reading["timestamp"],
            "target_class": target_class,
            "base_value": round(base_value, 4),
            "predicted_probability": round(float(predicted_prob), 4),
            "contributions": contributions,
            "reconstructed_probability": reconstructed,
            "explanation_text": text,
            "causality_disclaimer": (
                "SHAP values explain how features influenced the scikit-learn Random Forest probability — "
                "they do not prove physical causality or independently diagnose physical sensor faults."
            ),
            "sensor_caveats": caveats,
            "method": "shap_tree_explainer",
        }
