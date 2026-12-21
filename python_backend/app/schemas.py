"""Pydantic v2 request and normalized telemetry schemas for XIoT v1.0."""

from __future__ import annotations

from typing import Any, Dict, Literal, Optional

from pydantic import BaseModel, Field

OperatingMode = Literal["simulation", "hardware"]
SensorKey = Literal[
    "temperature",
    "humidity",
    "gas_level",
    "air_quality",
    "motion",
    "light_level",
    "sound_level",
]
SensorFaultMode = Literal[
    "NORMAL",
    "DISCONNECTED",
    "STUCK",
    "BIASED_HIGH",
    "BIASED_LOW",
    "NOISY",
    "RANDOM_SPIKES",
    "INTERMITTENT",
]
ActuatorKey = Literal["ventilation_fan", "lighting", "alarm", "cooling_system"]
ActuatorFaultMode = Literal[
    "OPERATIONAL",
    "NOT_INSTALLED",
    "FAULTY",
    "UNRESPONSIVE",
    "COMMAND_NOT_ACKNOWLEDGED",
]


class ModeUpdateRequest(BaseModel):
    mode: OperatingMode


class Esp32RawPayload(BaseModel):
    device_id: str = Field(..., min_length=1, max_length=64)
    temperature: Optional[float] = None
    humidity: Optional[float] = None
    mq2: Optional[float] = None
    mq135: Optional[float] = None
    ldr: Optional[bool] = None
    pir: Optional[bool] = None
    sound: Optional[bool] = None
    timestamp: Optional[str] = None


class EnvironmentPatchRequest(BaseModel):
    temperature: Optional[float] = Field(default=None, ge=-10, le=80)
    humidity: Optional[float] = Field(default=None, ge=0, le=100)
    gas_level: Optional[float] = Field(default=None, ge=0, le=4095)
    air_quality: Optional[float] = Field(default=None, ge=0, le=4095)
    motion: Optional[bool] = None
    light_level: Optional[bool] = None
    sound_level: Optional[bool] = None


class SensorFaultRequest(BaseModel):
    sensor: SensorKey
    fault_mode: SensorFaultMode


class ActuatorFaultRequest(BaseModel):
    actuator_id: ActuatorKey
    fault_mode: ActuatorFaultMode


class PresetRequest(BaseModel):
    preset_id: str


class ActuatorCommandRequest(BaseModel):
    actuator_id: ActuatorKey
    action: Literal["ACTIVATE", "DEACTIVATE", "HOLD"] = "ACTIVATE"


class DecisionApprovalRequest(BaseModel):
    approved: bool


class GenerateReportRequest(BaseModel):
    event_id: Optional[str] = None


class NotificationTestRequest(BaseModel):
    message: Optional[str] = None


class ConfigPatchRequest(BaseModel):
    values: Dict[str, Any] = Field(default_factory=dict)
