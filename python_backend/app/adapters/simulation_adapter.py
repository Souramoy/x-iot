"""Persistent virtual room simulation adapter with ground-truth vs reported fault separation."""

from __future__ import annotations

import copy
import random
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from app.config import SENSOR_KEYS

DEFAULT_ENV: Dict[str, Any] = {
    "temperature": 23.5,
    "humidity": 50.0,
    "gas_level": 480.0,
    "air_quality": 415.0,
    "motion": False,
    "light_level": True,
    "sound_level": False,
}

SIMULATION_PRESETS: List[Dict[str, Any]] = [
    {
        "id": "normal_baseline",
        "name": "Normal Baseline",
        "description": "Calm ambient conditions with all 7 sensors healthy.",
        "environment": copy.deepcopy(DEFAULT_ENV),
        "faults": {},
    },
    {
        "id": "temperature_hazard",
        "name": "Temperature Hazard",
        "description": "Overheated room (~36.2°C) triggering historical reuse of the cooling fan policy.",
        "environment": {
            "temperature": 36.2,
            "humidity": 43.0,
            "gas_level": 520.0,
            "air_quality": 485.0,
            "motion": True,
            "light_level": True,
            "sound_level": False,
        },
        "faults": {},
    },
    {
        "id": "gas_hazard",
        "name": "Gas Hazard (MQ-2)",
        "description": "Elevated uncalibrated MQ-2 reading forcing human-approval safety hold.",
        "environment": {
            "temperature": 26.8,
            "humidity": 52.0,
            "gas_level": 2980.0,
            "air_quality": 1450.0,
            "motion": False,
            "light_level": True,
            "sound_level": False,
        },
        "faults": {},
    },
    {
        "id": "poor_air_quality",
        "name": "Poor Air Quality (MQ-135)",
        "description": "High uncalibrated MQ-135 reading while MQ-2 remains moderate.",
        "environment": {
            "temperature": 25.5,
            "humidity": 61.0,
            "gas_level": 780.0,
            "air_quality": 2650.0,
            "motion": True,
            "light_level": True,
            "sound_level": False,
        },
        "faults": {},
    },
    {
        "id": "fire_suspected",
        "name": "Fire Suspected",
        "description": "Extreme heat, low humidity, and elevated raw MQ-2/MQ-135 readings.",
        "environment": {
            "temperature": 56.5,
            "humidity": 21.0,
            "gas_level": 3420.0,
            "air_quality": 3300.0,
            "motion": True,
            "light_level": True,
            "sound_level": True,
        },
        "faults": {},
    },
    {
        "id": "low_light",
        "name": "Low Light",
        "description": "Dark LDR state under normal ambient readings.",
        "environment": {
            "temperature": 22.8,
            "humidity": 49.0,
            "gas_level": 440.0,
            "air_quality": 410.0,
            "motion": True,
            "light_level": False,
            "sound_level": False,
        },
        "faults": {},
    },
    {
        "id": "high_activity",
        "name": "High Activity",
        "description": "Sustained PIR motion and LM393 sound detections in nominal room conditions.",
        "environment": {
            "temperature": 24.4,
            "humidity": 51.0,
            "gas_level": 495.0,
            "air_quality": 460.0,
            "motion": True,
            "light_level": True,
            "sound_level": True,
        },
        "faults": {},
    },
    {
        "id": "critical_environment",
        "name": "Critical Environment",
        "description": "Compounded high heat, humidity, and extreme raw MQ readings.",
        "environment": {
            "temperature": 48.0,
            "humidity": 84.0,
            "gas_level": 3580.0,
            "air_quality": 3480.0,
            "motion": True,
            "light_level": False,
            "sound_level": True,
        },
        "faults": {},
    },
    {
        "id": "sensor_fault_demo",
        "name": "Sensor Fault Demo",
        "description": "Actual room stays cool (24°C) while temperature sensor is biased high (+18°C).",
        "environment": {
            "temperature": 24.0,
            "humidity": 50.0,
            "gas_level": 470.0,
            "air_quality": 410.0,
            "motion": False,
            "light_level": True,
            "sound_level": False,
        },
        "faults": {"temperature": "BIASED_HIGH"},
    },
]


class SimulationAdapter:
    """Produces normalized telemetry every tick with persistent manual overrides."""

    def __init__(self) -> None:
        self.running: bool = True
        self.tick_count: int = 0
        self.active_preset: str = "normal_baseline"
        self.ground_truth: Dict[str, Any] = copy.deepcopy(DEFAULT_ENV)
        self.faults: Dict[str, str] = {k: "NORMAL" for k in SENSOR_KEYS}
        self._stuck_cache: Dict[str, Any] = {}
        self.last_tick_at: str | None = None

    def start(self) -> None:
        self.running = True

    def pause(self) -> None:
        self.running = False

    def reset_environment(self) -> None:
        self.ground_truth = copy.deepcopy(DEFAULT_ENV)
        self.faults = {k: "NORMAL" for k in SENSOR_KEYS}
        self._stuck_cache.clear()
        self.active_preset = "normal_baseline"

    def update_environment(self, patch: Dict[str, Any]) -> None:
        for key in SENSOR_KEYS:
            if key in patch and patch[key] is not None:
                self.ground_truth[key] = patch[key]
        self.active_preset = "custom_manual"

    def set_sensor_fault(self, sensor: str, fault_mode: str) -> None:
        if sensor not in SENSOR_KEYS:
            raise ValueError(f"Unknown sensor: {sensor}")
        self.faults[sensor] = fault_mode
        if fault_mode == "STUCK":
            self._stuck_cache[sensor] = self.ground_truth[sensor]
        else:
            self._stuck_cache.pop(sensor, None)

    def apply_preset(self, preset_id: str) -> Dict[str, Any] | None:
        preset = next((p for p in SIMULATION_PRESETS if p["id"] == preset_id), None)
        if not preset:
            return None
        self.ground_truth = copy.deepcopy(preset["environment"])
        self.faults = {k: "NORMAL" for k in SENSOR_KEYS}
        self._stuck_cache.clear()
        for sensor, mode in preset.get("faults", {}).items():
            self.set_sensor_fault(sensor, mode)
        self.active_preset = preset_id
        return preset

    def apply_actuator_physics(self, active_actuators: List[str]) -> None:
        """Gradually adjust ground truth when simulated actuators are active."""
        if "ventilation_fan" in active_actuators:
            if self.ground_truth["temperature"] > 23.5:
                self.ground_truth["temperature"] = round(max(23.5, self.ground_truth["temperature"] - 0.55), 2)
            if self.ground_truth["air_quality"] > 430:
                self.ground_truth["air_quality"] = round(max(430.0, self.ground_truth["air_quality"] - 65.0), 1)
            if self.ground_truth["gas_level"] > 500:
                self.ground_truth["gas_level"] = round(max(500.0, self.ground_truth["gas_level"] - 55.0), 1)

        if "cooling_system" in active_actuators:
            if self.ground_truth["temperature"] > 22.0:
                self.ground_truth["temperature"] = round(max(22.0, self.ground_truth["temperature"] - 0.9), 2)

        if "lighting" in active_actuators:
            self.ground_truth["light_level"] = True

    def next_reading(self) -> Dict[str, Any]:
        """Generate one normalized v1.0 telemetry reading without altering manual baselines."""
        self.tick_count += 1
        now_iso = datetime.now(timezone.utc).isoformat()
        self.last_tick_at = now_iso

        status: Dict[str, str] = {}
        reported: Dict[str, Any] = {}

        for key in SENSOR_KEYS:
            truth = self.ground_truth[key]
            fault = self.faults.get(key, "NORMAL")
            is_bool = isinstance(truth, bool)

            if fault == "DISCONNECTED":
                reported[key] = None
                status[key] = "DISCONNECTED"
            elif fault == "INTERMITTENT" and self.tick_count % 3 == 0:
                reported[key] = None
                status[key] = "MISSING"
            elif fault == "STUCK":
                reported[key] = self._stuck_cache.get(key, truth)
                status[key] = "VALID"
            elif is_bool:
                reported[key] = truth
                status[key] = "VALID"
            elif fault == "BIASED_HIGH":
                offset = 18.0 if key == "temperature" else (22.0 if key == "humidity" else 900.0)
                reported[key] = round(float(truth) + offset + random.uniform(-0.2, 0.2), 1)
                status[key] = "VALID"
            elif fault == "BIASED_LOW":
                offset = -16.0 if key == "temperature" else (-24.0 if key == "humidity" else -600.0)
                reported[key] = round(max(0.0, float(truth) + offset + random.uniform(-0.2, 0.2)), 1)
                status[key] = "VALID"
            elif fault == "NOISY":
                spread = 7.5 if key == "temperature" else (14.0 if key == "humidity" else 480.0)
                reported[key] = round(max(0.0, float(truth) + random.uniform(-spread, spread)), 1)
                status[key] = "VALID"
            elif fault == "RANDOM_SPIKES":
                spike = 26.0 if key == "temperature" else (30.0 if key == "humidity" else 1600.0)
                reported[key] = round(float(truth) + (spike if random.random() > 0.45 else random.uniform(-0.2, 0.2)), 1)
                status[key] = "VALID"
            else:
                jitter = 0.2 if key == "temperature" else (0.6 if key == "humidity" else 18.0)
                val = float(truth) + random.uniform(-jitter, jitter)
                if key in ("gas_level", "air_quality"):
                    reported[key] = int(max(0, min(4095, round(val))))
                elif key == "humidity":
                    reported[key] = round(max(0.0, min(100.0, val)), 1)
                else:
                    reported[key] = round(val, 1)
                status[key] = "VALID"

        return {
            "id": f"tel-{uuid.uuid4().hex[:10]}",
            "schema_version": "1.0",
            "device_id": "sim_node_01",
            "source": "simulation",
            "timestamp": now_iso,
            **reported,
            "sensor_status": status,
            "ground_truth": copy.deepcopy(self.ground_truth),
            "injected_faults": copy.deepcopy(self.faults),
            "metadata": {
                "calibration_status": "simulated_baseline",
                "note": "Virtual simulation room reading; MQ-2/MQ-135 represent uncalibrated raw ADC counts.",
            },
        }

    def status_snapshot(self) -> Dict[str, Any]:
        return {
            "running": self.running,
            "tick_count": self.tick_count,
            "ground_truth": copy.deepcopy(self.ground_truth),
            "faults": copy.deepcopy(self.faults),
            "active_preset": self.active_preset,
            "last_tick_at": self.last_tick_at,
        }
