"""Environment-driven settings and shared sensor metadata for XIoT Python backend."""

from __future__ import annotations

import os
from typing import Any, Dict, List

from dotenv import load_dotenv

load_dotenv()

DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./xiot.db")
CORS_ORIGINS: List[str] = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173").split(",")
    if origin.strip()
]

HARDWARE_API_URL: str = os.getenv("HARDWARE_API_URL", "").strip()
HARDWARE_API_KEY: str = os.getenv("HARDWARE_API_KEY", "").strip()
HARDWARE_DEVICE_ID: str = os.getenv("HARDWARE_DEVICE_ID", "esp32_01").strip()
HARDWARE_POLL_INTERVAL_MS: int = int(os.getenv("HARDWARE_POLL_INTERVAL_MS", "2500"))

INGEST_KEY: str = os.getenv("INGEST_KEY", "").strip()
READ_KEY: str = os.getenv("READ_KEY", "").strip()
GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()

SMTP_HOST: str = os.getenv("SMTP_HOST", "").strip()
SMTP_PORT: int = int(os.getenv("SMTP_PORT", "587"))
SMTP_USER: str = os.getenv("SMTP_USER", "").strip()
SMTP_PASSWORD: str = os.getenv("SMTP_PASSWORD", "").strip()
SMTP_FROM: str = os.getenv("SMTP_FROM", SMTP_USER).strip()

TWILIO_ACCOUNT_SID: str = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
TWILIO_AUTH_TOKEN: str = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
TWILIO_FROM_NUMBER: str = os.getenv("TWILIO_FROM_NUMBER", "").strip()
TWILIO_CONTENT_SID: str = os.getenv("TWILIO_CONTENT_SID", "").strip()
TWILIO_MESSAGING_SERVICE_SID: str = os.getenv("TWILIO_MESSAGING_SERVICE_SID", "").strip()

SENSOR_KEYS: List[str] = [
    "temperature",
    "humidity",
    "gas_level",
    "air_quality",
    "motion",
    "light_level",
    "sound_level",
]

SENSOR_METADATA: Dict[str, Dict[str, Any]] = {
    "temperature": {
        "label": "Temperature",
        "esp32Sensor": "DHT11",
        "esp32Pin": "GPIO 4",
        "unit": "°C",
        "isBoolean": False,
        "isRawAdc": False,
        "min": -10,
        "max": 80,
        "normalMin": 18,
        "normalMax": 29,
        "maxRatePerTick": 6.0,
    },
    "humidity": {
        "label": "Humidity",
        "esp32Sensor": "DHT11",
        "esp32Pin": "GPIO 4",
        "unit": "% RH",
        "isBoolean": False,
        "isRawAdc": False,
        "min": 0,
        "max": 100,
        "normalMin": 35,
        "normalMax": 70,
        "maxRatePerTick": 12.0,
    },
    "gas_level": {
        "label": "Gas Sensor (MQ-2)",
        "esp32Sensor": "MQ-2",
        "esp32Pin": "GPIO 32",
        "unit": "ADC raw",
        "isBoolean": False,
        "isRawAdc": True,
        "min": 0,
        "max": 4095,
        "normalMin": 200,
        "normalMax": 1100,
        "maxRatePerTick": 650.0,
    },
    "air_quality": {
        "label": "Air Quality (MQ-135)",
        "esp32Sensor": "MQ-135",
        "esp32Pin": "GPIO 35",
        "unit": "ADC raw",
        "isBoolean": False,
        "isRawAdc": True,
        "min": 0,
        "max": 4095,
        "normalMin": 200,
        "normalMax": 1050,
        "maxRatePerTick": 650.0,
    },
    "motion": {
        "label": "Motion (PIR)",
        "esp32Sensor": "PIR",
        "esp32Pin": "GPIO 5",
        "unit": "digital",
        "isBoolean": True,
        "isRawAdc": False,
        "min": 0,
        "max": 1,
        "normalMin": 0,
        "normalMax": 1,
        "maxRatePerTick": 1.0,
    },
    "light_level": {
        "label": "Light (LDR)",
        "esp32Sensor": "LDR module",
        "esp32Pin": "GPIO 34",
        "unit": "digital",
        "isBoolean": True,
        "isRawAdc": False,
        "min": 0,
        "max": 1,
        "normalMin": 0,
        "normalMax": 1,
        "maxRatePerTick": 1.0,
    },
    "sound_level": {
        "label": "Sound (LM393)",
        "esp32Sensor": "LM393",
        "esp32Pin": "GPIO 13",
        "unit": "digital",
        "isBoolean": True,
        "isRawAdc": False,
        "min": 0,
        "max": 1,
        "normalMin": 0,
        "normalMax": 1,
        "maxRatePerTick": 1.0,
    },
}
