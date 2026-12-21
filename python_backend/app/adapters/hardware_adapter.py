"""ESP32 REST API hardware telemetry adapter with strict validation and staleness checks.

Never fabricates sensor readings or coerces missing values to 0.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Tuple

from app.config import HARDWARE_API_KEY, HARDWARE_API_URL, HARDWARE_DEVICE_ID, HARDWARE_POLL_INTERVAL_MS, SENSOR_METADATA


class HardwareAdapter:
    def __init__(self) -> None:
        self.device_id: str = HARDWARE_DEVICE_ID
        self.ingested_count: int = 0
        self.last_successful_at: datetime | None = None
        self.last_error: str | None = None
        self._history: List[Dict[str, Any]] = []

    def validate_and_normalize(self, raw: Dict[str, Any]) -> Tuple[bool, Dict[str, Any] | None, List[str]]:
        errors: List[str] = []
        device_id = str(raw.get("device_id") or "").strip()
        if not device_id:
            return False, None, ["Missing required field: device_id"]

        field_map = {
            "temperature": "temperature",
            "humidity": "humidity",
            "mq2": "gas_level",
            "mq135": "air_quality",
            "pir": "motion",
            "ldr": "light_level",
            "sound": "sound_level",
        }

        normalized_values: Dict[str, Any] = {}
        sensor_status: Dict[str, str] = {}

        for raw_key, internal_key in field_map.items():
            meta = SENSOR_METADATA[internal_key]
            val = raw.get(raw_key)
            if val is None:
                normalized_values[internal_key] = None
                sensor_status[internal_key] = "MISSING"
                errors.append(f"{raw_key} is missing (kept as null, never coerced to 0).")
                continue

            if meta["isBoolean"]:
                if isinstance(val, bool):
                    normalized_values[internal_key] = val
                    sensor_status[internal_key] = "VALID"
                else:
                    normalized_values[internal_key] = None
                    sensor_status[internal_key] = "INVALID"
                    errors.append(f"{raw_key} expected boolean, got {type(val).__name__}.")
            else:
                try:
                    num = float(val)
                except (TypeError, ValueError):
                    normalized_values[internal_key] = None
                    sensor_status[internal_key] = "INVALID"
                    errors.append(f"{raw_key} is not a valid number.")
                    continue

                if num < meta["min"] or num > meta["max"]:
                    normalized_values[internal_key] = num
                    sensor_status[internal_key] = "INVALID"
                    errors.append(f"{raw_key}={num} outside plausible bounds [{meta['min']}, {meta['max']}].")
                else:
                    normalized_values[internal_key] = int(round(num)) if meta["isRawAdc"] else round(num, 2)
                    sensor_status[internal_key] = "VALID"

        now = datetime.now(timezone.utc)
        ts = raw.get("timestamp") or now.isoformat()

        reading = {
            "id": f"hw-{uuid.uuid4().hex[:10]}",
            "schema_version": "1.0",
            "device_id": device_id,
            "source": "hardware",
            "timestamp": ts,
            **normalized_values,
            "sensor_status": sensor_status,
            "metadata": {
                "esp32_pin_map_version": "esp32-v1",
                "calibration_status": "uncalibrated_raw_adc",
                "note": "ESP32 hardware telemetry; MQ-2 and MQ-135 are raw 12-bit ADC counts.",
            },
        }

        self.device_id = device_id
        self.last_successful_at = now
        self.ingested_count += 1
        self.last_error = None
        self._history.append(reading)
        self._history = self._history[-200:]
        return True, reading, errors

    def get_latest(self, device_id: str | None = None) -> Dict[str, Any] | None:
        if not device_id:
            return self._history[-1] if self._history else None
        for r in reversed(self._history):
            if r["device_id"] == device_id:
                return r
        return None

    def get_history(self, device_id: str | None = None, limit: int = 50) -> List[Dict[str, Any]]:
        rows = [r for r in self._history if not device_id or r["device_id"] == device_id]
        return rows[-limit:]

    def get_status(self, stale_threshold_sec: int = 15) -> Dict[str, Any]:
        now = datetime.now(timezone.utc)
        secs_since = None
        if self.last_successful_at is not None:
            secs_since = round((now - self.last_successful_at).total_seconds(), 1)

        if self.last_successful_at is None:
            conn_state = "DISCONNECTED"
        elif secs_since is not None and secs_since > stale_threshold_sec:
            conn_state = "STALE_DATA"
        else:
            conn_state = "CONNECTED"

        return {
            "connection_state": conn_state,
            "configured": bool(HARDWARE_API_URL or self.ingested_count > 0),
            "device_id": self.device_id,
            "api_url_configured": bool(HARDWARE_API_URL),
            "api_key_configured": bool(HARDWARE_API_KEY),
            "poll_interval_ms": HARDWARE_POLL_INTERVAL_MS,
            "last_successful_reading_at": self.last_successful_at.isoformat() if self.last_successful_at else None,
            "seconds_since_last_reading": secs_since,
            "last_error": self.last_error,
            "latest_telemetry": self._history[-1] if self._history else None,
            "ingested_count": self.ingested_count,
        }
