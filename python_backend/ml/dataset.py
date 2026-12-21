"""Reproducible dataset generator and CSV loader for XIoT Random Forest training.

IMPORTANT:
- Synthetic data is strictly for initial development and pipeline testing.
- Never report synthetic validation metrics as real-world sensor accuracy.
- Pass a real labeled ESP32 CSV via ``load_dataset_from_csv`` when available.
"""

from __future__ import annotations

from pathlib import Path
from typing import List, Tuple

import numpy as np
import pandas as pd

FEATURE_ORDER: List[str] = [
    "temperature",
    "humidity",
    "gas_level",
    "air_quality",
    "motion",
    "light_level",
    "sound_level",
]

ENVIRONMENTAL_CLASSES: List[str] = [
    "NORMAL",
    "GAS_HAZARD",
    "POOR_AIR_QUALITY",
    "TEMPERATURE_HAZARD",
    "HIGH_ACTIVITY",
    "LOW_LIGHT",
    "FIRE_SUSPECTED",
    "CRITICAL_ENVIRONMENT",
    "SENSOR_ANOMALY",
]

CLASS_TO_INDEX = {name: idx for idx, name in enumerate(ENVIRONMENTAL_CLASSES)}


def generate_synthetic_dataset(
    samples_per_class: int = 150,
    seed: int = 202612,
) -> pd.DataFrame:
    """Generate a reproducible synthetic DataFrame with documented class definitions."""
    rng = np.random.default_rng(seed)
    rows = []

    def add(label: str, temp: float, hum: float, gas: float, aq: float, motion: int, light: int, sound: int) -> None:
        rows.append(
            {
                "temperature": float(temp),
                "humidity": float(hum),
                "gas_level": float(gas),
                "air_quality": float(aq),
                "motion": int(motion),
                "light_level": int(light),
                "sound_level": int(sound),
                "label": label,
            }
        )

    for i in range(samples_per_class):
        # 1. NORMAL — comfortable baseline
        add(
            "NORMAL",
            rng.uniform(19.0, 29.0),
            rng.uniform(36.0, 68.0),
            rng.uniform(240.0, 920.0),
            rng.uniform(220.0, 900.0),
            int(rng.random() > 0.70),
            1,
            int(rng.random() > 0.85),
        )

        # 2. GAS_HAZARD — high raw MQ-2 ADC, moderate ambient temp
        add(
            "GAS_HAZARD",
            rng.uniform(20.0, 34.5),
            rng.uniform(35.0, 72.0),
            rng.uniform(2200.0, 3650.0),
            rng.uniform(950.0, 1950.0),
            int(rng.random() > 0.50),
            int(rng.random() > 0.25),
            int(rng.random() > 0.60),
        )

        # 3. POOR_AIR_QUALITY — elevated raw MQ-135 ADC, safe MQ-2
        add(
            "POOR_AIR_QUALITY",
            rng.uniform(21.0, 31.5),
            rng.uniform(42.0, 76.0),
            rng.uniform(450.0, 1280.0),
            rng.uniform(1850.0, 3300.0),
            int(rng.random() > 0.45),
            1,
            int(rng.random() > 0.70),
        )

        # 4. TEMPERATURE_HAZARD — elevated temperature, moderate raw gas/air
        add(
            "TEMPERATURE_HAZARD",
            rng.uniform(32.5, 44.5),
            rng.uniform(26.0, 62.0),
            rng.uniform(350.0, 1050.0),
            rng.uniform(350.0, 1100.0),
            int(rng.random() > 0.40),
            1,
            int(rng.random() > 0.75),
        )

        # 5. HIGH_ACTIVITY — motion + sound active under normal conditions
        add(
            "HIGH_ACTIVITY",
            rng.uniform(20.5, 29.0),
            rng.uniform(38.0, 66.0),
            rng.uniform(300.0, 920.0),
            rng.uniform(300.0, 950.0),
            1,
            1,
            1,
        )

        # 6. LOW_LIGHT — dark LDR state under normal ambient conditions
        add(
            "LOW_LIGHT",
            rng.uniform(18.5, 28.5),
            rng.uniform(36.0, 68.0),
            rng.uniform(250.0, 900.0),
            rng.uniform(230.0, 880.0),
            int(rng.random() > 0.30),
            0,
            int(rng.random() > 0.75),
        )

        # 7. FIRE_SUSPECTED — extreme heat + low humidity + high MQ-2 & MQ-135
        add(
            "FIRE_SUSPECTED",
            rng.uniform(47.0, 68.0),
            rng.uniform(10.0, 33.0),
            rng.uniform(2650.0, 3950.0),
            rng.uniform(2450.0, 3900.0),
            int(rng.random() > 0.30),
            int(rng.random() > 0.30),
            int(rng.random() > 0.35),
        )

        # 8. CRITICAL_ENVIRONMENT — compounded heat + high humidity + extreme raw MQ
        add(
            "CRITICAL_ENVIRONMENT",
            rng.uniform(41.5, 58.0),
            rng.uniform(72.0, 96.0),
            rng.uniform(3100.0, 4020.0),
            rng.uniform(2950.0, 4000.0),
            int(rng.random() > 0.25),
            int(rng.random() > 0.50),
            1,
        )

        # 9. SENSOR_ANOMALY — implausible extreme out-of-band combinations
        variant = i % 3
        if variant == 0:
            add("SENSOR_ANOMALY", rng.uniform(-8.0, 4.0), rng.uniform(8.0, 22.0), rng.uniform(0.0, 90.0), rng.uniform(0.0, 90.0), 0, 1, 0)
        elif variant == 1:
            add("SENSOR_ANOMALY", rng.uniform(64.0, 79.0), rng.uniform(88.0, 99.0), rng.uniform(0.0, 120.0), rng.uniform(0.0, 120.0), 0, 0, 0)
        else:
            add("SENSOR_ANOMALY", rng.uniform(18.0, 28.0), rng.uniform(40.0, 60.0), rng.uniform(3850.0, 4095.0), rng.uniform(0.0, 110.0), 0, 1, 0)

    return pd.DataFrame(rows)


def load_dataset_from_csv(csv_path: Path) -> Tuple[pd.DataFrame, str]:
    """Load and validate a real labeled CSV dataset for future model retraining."""
    df = pd.read_csv(csv_path)
    required = set(FEATURE_ORDER) | {"label"}
    missing = required - set(df.columns)
    if missing:
        raise ValueError(f"CSV dataset is missing required columns: {sorted(missing)}")

    unknown_labels = set(df["label"].unique()) - set(ENVIRONMENTAL_CLASSES)
    if unknown_labels:
        raise ValueError(f"CSV contains unsupported labels: {sorted(unknown_labels)}")

    return df[FEATURE_ORDER + ["label"]].dropna(), f"Real CSV Dataset ({csv_path.name})"
