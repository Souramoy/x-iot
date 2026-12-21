"""Relational SQLAlchemy ORM schema covering all 16 XIoT tables."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Device(Base):
    __tablename__ = "devices"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(128))
    source: Mapped[str] = mapped_column(String(32), index=True)
    hardware_type: Mapped[str] = mapped_column(String(64))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Sensor(Base):
    __tablename__ = "sensors"

    id: Mapped[str] = mapped_column(String(96), primary_key=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    sensor_key: Mapped[str] = mapped_column(String(64), index=True)
    hardware_module: Mapped[str] = mapped_column(String(64))
    gpio_pin: Mapped[str] = mapped_column(String(32))
    unit: Mapped[str] = mapped_column(String(32))
    is_raw_adc: Mapped[bool] = mapped_column(Boolean, default=False)


class TelemetryReadingModel(Base):
    __tablename__ = "telemetry_readings"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    schema_version: Mapped[str] = mapped_column(String(16), default="1.0")
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    source: Mapped[str] = mapped_column(String(32), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    humidity: Mapped[float | None] = mapped_column(Float, nullable=True)
    gas_level: Mapped[float | None] = mapped_column(Float, nullable=True)
    air_quality: Mapped[float | None] = mapped_column(Float, nullable=True)
    motion: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    light_level: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    sound_level: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    sensor_status: Mapped[dict] = mapped_column(JSON, default=dict)
    ground_truth: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    injected_faults: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    metadata_json: Mapped[dict | None] = mapped_column(JSON, nullable=True)


class SensorHealthRecordModel(Base):
    __tablename__ = "sensor_health_records"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    sensor_key: Mapped[str] = mapped_column(String(64), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    health_status: Mapped[str] = mapped_column(String(32), index=True)
    validity_status: Mapped[str] = mapped_column(String(32))
    reliability_score: Mapped[int] = mapped_column(Integer)
    detected_fault: Mapped[str | None] = mapped_column(String(64), nullable=True)
    reported_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    ground_truth_value: Mapped[str | None] = mapped_column(String(64), nullable=True)
    evidence: Mapped[list] = mapped_column(JSON, default=list)
    checks: Mapped[dict] = mapped_column(JSON, default=dict)


class EnvironmentalEventModel(Base):
    __tablename__ = "environmental_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    source: Mapped[str] = mapped_column(String(32), index=True)
    event_type: Mapped[str] = mapped_column(String(64), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    telemetry_snapshot: Mapped[dict] = mapped_column(JSON, default=dict)
    sensor_health_avg: Mapped[int] = mapped_column(Integer, default=100)
    prediction_confidence: Mapped[float] = mapped_column(Float, default=0.0)
    shap_top_feature: Mapped[str] = mapped_column(String(64))
    recommended_response: Mapped[str] = mapped_column(String(256))
    executed_response: Mapped[str] = mapped_column(String(64))
    verification_outcome: Mapped[str] = mapped_column(String(64), default="PENDING")
    final_status: Mapped[str] = mapped_column(String(64), default="ACTIVE")
    is_seed_demo: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str] = mapped_column(Text, default="")


class MlPredictionModel(Base):
    __tablename__ = "ml_predictions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    device_id: Mapped[str] = mapped_column(ForeignKey("devices.id"), index=True)
    telemetry_id: Mapped[str] = mapped_column(ForeignKey("telemetry_readings.id"), index=True)
    model_name: Mapped[str] = mapped_column(String(128))
    model_version: Mapped[str] = mapped_column(String(64))
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    predicted_class: Mapped[str] = mapped_column(String(64), index=True)
    confidence: Mapped[float] = mapped_column(Float)
    probabilities: Mapped[list] = mapped_column(JSON, default=list)
    input_features: Mapped[dict] = mapped_column(JSON, default=dict)
    unavailable_sensors: Mapped[list] = mapped_column(JSON, default=list)
    degraded_sensors: Mapped[list] = mapped_column(JSON, default=list)


class ShapExplanationModel(Base):
    __tablename__ = "shap_explanations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    prediction_id: Mapped[str] = mapped_column(ForeignKey("ml_predictions.id"), index=True)
    telemetry_id: Mapped[str] = mapped_column(ForeignKey("telemetry_readings.id"), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    target_class: Mapped[str] = mapped_column(String(64))
    base_value: Mapped[float] = mapped_column(Float)
    predicted_probability: Mapped[float] = mapped_column(Float)
    contributions: Mapped[list] = mapped_column(JSON, default=list)
    reconstructed_probability: Mapped[float] = mapped_column(Float)
    explanation_text: Mapped[str] = mapped_column(Text)
    sensor_caveats: Mapped[list] = mapped_column(JSON, default=list)
    method: Mapped[str] = mapped_column(String(64), default="shap_tree_explainer")


class HistoricalEventMatchModel(Base):
    __tablename__ = "historical_event_matches"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    event_id: Mapped[str] = mapped_column(ForeignKey("environmental_events.id"), index=True)
    matched_event_id: Mapped[str] = mapped_column(ForeignKey("environmental_events.id"), index=True)
    similarity_score: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class ResponsePolicyModel(Base):
    __tablename__ = "response_policies"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    event_class: Mapped[str] = mapped_column(String(64), index=True)
    name: Mapped[str] = mapped_column(String(128))
    target_actuator: Mapped[str | None] = mapped_column(String(64), nullable=True)
    action_mode: Mapped[str] = mapped_column(String(32))
    safety_constraints: Mapped[list] = mapped_column(JSON, default=list)
    description: Mapped[str] = mapped_column(Text)
    success_count: Mapped[int] = mapped_column(Integer, default=0)
    failure_count: Mapped[int] = mapped_column(Integer, default=0)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class AutonomousDecisionModel(Base):
    __tablename__ = "autonomous_decisions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    event_id: Mapped[str] = mapped_column(ForeignKey("environmental_events.id"), index=True)
    telemetry_id: Mapped[str] = mapped_column(ForeignKey("telemetry_readings.id"), index=True)
    policy_id: Mapped[str | None] = mapped_column(ForeignKey("response_policies.id"), nullable=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    predicted_class: Mapped[str] = mapped_column(String(64))
    prediction_confidence: Mapped[float] = mapped_column(Float)
    decision_mode: Mapped[str] = mapped_column(String(64))
    selected_action_label: Mapped[str] = mapped_column(String(256))
    selected_actuator: Mapped[str | None] = mapped_column(String(64), nullable=True)
    requires_human_approval: Mapped[bool] = mapped_column(Boolean, default=False)
    approval_status: Mapped[str] = mapped_column(String(32), default="NOT_REQUIRED")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)


class ActuatorModel(Base):
    __tablename__ = "actuators"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str] = mapped_column(Text)
    installed: Mapped[bool] = mapped_column(Boolean, default=True)
    operational_status: Mapped[str] = mapped_column(String(32), default="OPERATIONAL")
    fault_mode: Mapped[str] = mapped_column(String(64), default="OPERATIONAL")
    is_active: Mapped[bool] = mapped_column(Boolean, default=False)
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    response_delay_sec: Mapped[int] = mapped_column(Integer, default=2)
    last_command_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_acknowledged: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    last_command_id: Mapped[str | None] = mapped_column(String(64), nullable=True)


class ActuatorCommandModel(Base):
    __tablename__ = "actuator_commands"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    decision_id: Mapped[str] = mapped_column(String(64), index=True)
    event_id: Mapped[str] = mapped_column(String(64), index=True)
    device_id: Mapped[str] = mapped_column(String(64), index=True)
    actuator_id: Mapped[str] = mapped_column(ForeignKey("actuators.id"), index=True)
    action: Mapped[str] = mapped_column(String(32))
    requested_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False)
    acknowledgement_note: Mapped[str] = mapped_column(Text, default="")
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    status: Mapped[str] = mapped_column(String(64))


class ResponseVerificationModel(Base):
    __tablename__ = "response_verifications"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    command_id: Mapped[str] = mapped_column(ForeignKey("actuator_commands.id"), index=True)
    decision_id: Mapped[str] = mapped_column(String(64), index=True)
    event_id: Mapped[str] = mapped_column(String(64), index=True)
    actuator_id: Mapped[str] = mapped_column(String(64))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    elapsed_seconds: Mapped[int] = mapped_column(Integer, default=0)
    outcome: Mapped[str] = mapped_column(String(64), default="PENDING")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)


class IncidentReportModel(Base):
    __tablename__ = "incident_reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    incident_id: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    event_id: Mapped[str] = mapped_column(String(64), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    generator: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(32))
    event_classification: Mapped[str] = mapped_column(String(64))
    payload: Mapped[dict] = mapped_column(JSON, default=dict)


class NotificationModel(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True)
    trigger_type: Mapped[str] = mapped_column(String(64))
    severity: Mapped[str] = mapped_column(String(32))
    channel: Mapped[str] = mapped_column(String(32))
    recipient: Mapped[str] = mapped_column(String(128))
    subject: Mapped[str] = mapped_column(String(256))
    message: Mapped[str] = mapped_column(Text)
    delivery_status: Mapped[str] = mapped_column(String(64))
    event_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    retry_count: Mapped[int] = mapped_column(Integer, default=0)


class SystemConfigurationModel(Base):
    __tablename__ = "system_configurations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    operating_mode: Mapped[str] = mapped_column(String(32), default="simulation")
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
