"""Train the real scikit-learn RandomForestClassifier and persist model + metrics.

Usage:
    python -m ml.train
    python -m ml.train --csv path/to/real_esp32_data.csv --estimators 100
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

import joblib
import numpy as np
import shap
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import train_test_split

from ml.dataset import (
    CLASS_TO_INDEX,
    ENVIRONMENTAL_CLASSES,
    FEATURE_ORDER,
    generate_synthetic_dataset,
    load_dataset_from_csv,
)

SENSOR_LABELS: Dict[str, str] = {
    "temperature": "Temperature",
    "humidity": "Humidity",
    "gas_level": "Gas Sensor (MQ-2)",
    "air_quality": "Air Quality (MQ-135)",
    "motion": "Motion (PIR)",
    "light_level": "Light (LDR)",
    "sound_level": "Sound (LM393)",
}

DEFAULT_MODEL_DIR = Path(__file__).resolve().parent / "models"
DEFAULT_MODEL_PATH = DEFAULT_MODEL_DIR / "rf_env_model.joblib"
DEFAULT_METRICS_PATH = DEFAULT_MODEL_DIR / "metrics.json"


def train_model(
    csv_path: Path | None = None,
    n_estimators: int = 100,
    max_depth: int = 12,
    samples_per_class: int = 150,
    random_state: int = 4242,
    output_dir: Path = DEFAULT_MODEL_DIR,
) -> Dict[str, Any]:
    """Train scikit-learn RandomForestClassifier, evaluate, compute TreeSHAP importances, and save."""
    if csv_path is not None:
        df, dataset_label = load_dataset_from_csv(csv_path)
        model_version = "rf-env-v1.0-real-csv"
    else:
        df = generate_synthetic_dataset(samples_per_class=samples_per_class, seed=202612)
        dataset_label = "Synthetic Validation Dataset (NOT real-world sensor accuracy)"
        model_version = "rf-env-v1.0-sklearn-synth"

    X = df[FEATURE_ORDER]
    y = df["label"].map(CLASS_TO_INDEX).to_numpy()

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.25,
        stratify=y,
        random_state=random_state,
    )

    clf = RandomForestClassifier(
        n_estimators=n_estimators,
        max_depth=max_depth,
        min_samples_split=4,
        random_state=random_state,
        n_jobs=-1,
    )
    clf.fit(X_train, y_train)

    y_pred = clf.predict(X_test)
    labels_idx = list(range(len(ENVIRONMENTAL_CLASSES)))

    acc = float(accuracy_score(y_test, y_pred))
    precision, recall, f1, support = precision_recall_fscore_support(
        y_test,
        y_pred,
        labels=labels_idx,
        zero_division=0,
    )
    cm = confusion_matrix(y_test, y_pred, labels=labels_idx).tolist()

    per_class = [
        {
            "label": ENVIRONMENTAL_CLASSES[i],
            "support": int(support[i]),
            "precision": round(float(precision[i]), 4),
            "recall": round(float(recall[i]), 4),
            "f1": round(float(f1[i]), 4),
        }
        for i in labels_idx
    ]

    # Real global TreeSHAP feature importance averaged across held-out test samples
    explainer = shap.TreeExplainer(clf)
    shap_values = explainer.shap_values(X_test)
    # Handle both shap <0.45 (list of arrays) and shap >=0.45 (3D ndarray: n_samples x n_features x n_classes)
    if isinstance(shap_values, list):
        mean_abs = np.mean([np.mean(np.abs(sv), axis=0) for sv in shap_values], axis=0)
    else:
        arr = np.asarray(shap_values)
        mean_abs = np.mean(np.abs(arr), axis=(0, 2)) if arr.ndim == 3 else np.mean(np.abs(arr), axis=0)

    total_imp = float(np.sum(mean_abs)) or 1.0
    global_importance = sorted(
        [
            {
                "feature": feat,
                "label": SENSOR_LABELS[feat],
                "mean_abs_importance": round(float(mean_abs[idx]) / total_imp, 4),
            }
            for idx, feat in enumerate(FEATURE_ORDER)
        ],
        key=lambda item: item["mean_abs_importance"],
        reverse=True,
    )

    metrics: Dict[str, Any] = {
        "model_name": "Random Forest Environmental Classifier (scikit-learn)",
        "model_version": model_version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_label": dataset_label,
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "n_estimators": n_estimators,
        "max_depth": max_depth,
        "accuracy": round(acc, 4),
        "macro_precision": round(float(np.mean(precision)), 4),
        "macro_recall": round(float(np.mean(recall)), 4),
        "macro_f1": round(float(np.mean(f1)), 4),
        "classes": ENVIRONMENTAL_CLASSES,
        "per_class": per_class,
        "confusion_matrix": cm,
        "global_feature_importance": global_importance,
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "model": clf,
            "feature_order": FEATURE_ORDER,
            "classes": ENVIRONMENTAL_CLASSES,
            "model_version": model_version,
            "dataset_label": dataset_label,
            "metrics": metrics,
        },
        output_dir / "rf_env_model.joblib",
    )
    (output_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


def main() -> None:
    parser = argparse.ArgumentParser(description="Train XIoT scikit-learn RandomForest model.")
    parser.add_argument("--csv", type=Path, default=None, help="Optional real labeled ESP32 CSV dataset path.")
    parser.add_argument("--estimators", type=int, default=100, help="Number of trees in the Random Forest.")
    parser.add_argument("--max-depth", type=int, default=12, help="Maximum depth of each tree.")
    parser.add_argument("--samples-per-class", type=int, default=150, help="Synthetic samples per class.")
    args = parser.parse_args()

    metrics = train_model(
        csv_path=args.csv,
        n_estimators=args.estimators,
        max_depth=args.max_depth,
        samples_per_class=args.samples_per_class,
    )
    print(f"Saved model -> {DEFAULT_MODEL_PATH}")
    print(f"Dataset: {metrics['dataset_label']}")
    print(
        f"Train={metrics['train_samples']} | Test={metrics['test_samples']} | "
        f"Accuracy={metrics['accuracy']:.4f} | Macro F1={metrics['macro_f1']:.4f}"
    )


if __name__ == "__main__":
    main()
