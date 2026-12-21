"""XIoT FastAPI application matching the React dashboard REST API contract."""

from __future__ import annotations

from typing import Optional

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.adapters.simulation_adapter import SIMULATION_PRESETS
from app.config import CORS_ORIGINS, INGEST_KEY, READ_KEY
from app.database import init_db
from app.schemas import (
    ActuatorCommandRequest,
    ActuatorFaultRequest,
    DecisionApprovalRequest,
    EnvironmentPatchRequest,
    Esp32RawPayload,
    GenerateReportRequest,
    ModeUpdateRequest,
    NotificationTestRequest,
    PresetRequest,
    SensorFaultRequest,
)
from app.services.pipeline import XiotPipelineService

app = FastAPI(
    title="XIoT Explainable Intelligence API",
    version="1.0.0",
    description="Real Python backend using FastAPI, SQLAlchemy, scikit-learn RandomForestClassifier, and shap.TreeExplainer.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pipeline: XiotPipelineService | None = None


@app.on_event("startup")
def _startup() -> None:
    global pipeline
    init_db()
    pipeline = XiotPipelineService()


def _svc() -> XiotPipelineService:
    global pipeline
    if pipeline is None:
        init_db()
        pipeline = XiotPipelineService()
    return pipeline


def _check_key(provided: Optional[str], expected: str) -> None:
    if expected and (provided or "").strip() != expected:
        raise HTTPException(status_code=401, detail="Unauthorized: invalid or missing x-api-key.")


@app.get("/api/health")
def health() -> dict:
    svc = _svc()
    return {
        "ok": True,
        "service": "xiot-python-fastapi",
        "ml_engine": "scikit-learn RandomForestClassifier",
        "explainability": "shap.TreeExplainer",
        "mode": svc.config["operating_mode"],
    }


@app.get("/api/snapshot")
def get_snapshot() -> dict:
    return _svc().get_snapshot()


@app.patch("/api/mode")
def update_mode(body: ModeUpdateRequest) -> dict:
    svc = _svc()
    svc.config["operating_mode"] = body.mode
    if body.mode == "hardware":
        # Never show simulation readings as live hardware readings
        svc.sensor_health = []
        svc.latest_prediction = None
        svc.latest_explanation = None
        svc.latest_decision = None
    return svc.get_snapshot()


# ---------- Common Telemetry & ESP32 Hardware Endpoints ----------
@app.post("/api/telemetry/ingest", status_code=201)
@app.post("/api/hardware/telemetry", status_code=201)
def ingest_hardware(payload: Esp32RawPayload, x_api_key: Optional[str] = Header(default=None)) -> dict:
    _check_key(x_api_key, INGEST_KEY)
    svc = _svc()
    ok, reading, warnings = svc.hw_adapter.validate_and_normalize(payload.model_dump())
    if not ok or reading is None:
        raise HTTPException(status_code=400, detail={"error": "Invalid ESP32 payload", "details": warnings})
    if svc.config["operating_mode"] == "hardware":
        svc.process_telemetry(reading, auto_act=False)
    return {"ok": True, "ingested": reading, "warnings": warnings}


@app.get("/api/telemetry/latest")
def latest_telemetry(
    device_id: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    x_api_key: Optional[str] = Header(default=None),
) -> dict:
    svc = _svc()
    if source == "hardware":
        _check_key(x_api_key, READ_KEY)
        latest = svc.hw_adapter.get_latest(device_id)
        if not latest:
            raise HTTPException(status_code=404, detail="No hardware telemetry received yet.")
        return latest
    snap = svc.get_snapshot()
    if not snap["latest_telemetry"]:
        raise HTTPException(status_code=404, detail="No telemetry available.")
    return snap["latest_telemetry"]


@app.get("/api/telemetry/history")
def telemetry_history(
    device_id: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    x_api_key: Optional[str] = Header(default=None),
) -> list:
    svc = _svc()
    if source == "hardware":
        _check_key(x_api_key, READ_KEY)
        return svc.hw_adapter.get_history(device_id, limit)
    return [r for r in svc.telemetry_history if not device_id or r["device_id"] == device_id][-limit:]


@app.get("/api/hardware/status")
def hardware_status() -> dict:
    svc = _svc()
    return svc.hw_adapter.get_status(int(svc.config["stale_data_threshold_seconds"]))


# ---------- Simulation Lab Endpoints ----------
@app.post("/api/simulation/start")
def sim_start() -> dict:
    svc = _svc()
    svc.sim_adapter.start()
    return svc.get_snapshot()


@app.post("/api/simulation/pause")
def sim_pause() -> dict:
    svc = _svc()
    svc.sim_adapter.pause()
    return svc.get_snapshot()


@app.post("/api/simulation/tick")
def sim_tick() -> dict:
    svc = _svc()
    svc.run_simulation_tick()
    return svc.get_snapshot()


@app.post("/api/simulation/reset")
def sim_reset() -> dict:
    svc = _svc()
    svc.sim_adapter.reset_environment()
    for a in svc.actuators:
        a["is_active"] = False
        a["fault_mode"] = "OPERATIONAL"
        a["operational_status"] = "OPERATIONAL"
        a["installed"] = True
    svc.telemetry_history.clear()
    svc.run_simulation_tick()
    return svc.get_snapshot()


@app.post("/api/simulation/reset-environment")
def sim_reset_env() -> dict:
    svc = _svc()
    svc.sim_adapter.reset_environment()
    svc.telemetry_history.clear()
    svc.run_simulation_tick()
    return svc.get_snapshot()


@app.patch("/api/simulation/environment")
def sim_env(body: EnvironmentPatchRequest) -> dict:
    svc = _svc()
    svc.sim_adapter.update_environment(body.model_dump(exclude_none=True))
    svc.telemetry_history.clear()
    svc.run_simulation_tick()
    return svc.get_snapshot()


@app.patch("/api/simulation/sensor-fault")
def sim_sensor_fault(body: SensorFaultRequest) -> dict:
    svc = _svc()
    svc.sim_adapter.set_sensor_fault(body.sensor, body.fault_mode)
    svc.run_simulation_tick()
    return svc.get_snapshot()


@app.patch("/api/simulation/actuator-fault")
def sim_actuator_fault(body: ActuatorFaultRequest) -> dict:
    svc = _svc()
    act = next((a for a in svc.actuators if a["id"] == body.actuator_id), None)
    if not act:
        raise HTTPException(status_code=400, detail=f"Unknown actuator: {body.actuator_id}")
    act["fault_mode"] = body.fault_mode
    act["installed"] = body.fault_mode != "NOT_INSTALLED"
    act["operational_status"] = "OPERATIONAL" if body.fault_mode in ("OPERATIONAL", "COMMAND_NOT_ACKNOWLEDGED") else body.fault_mode
    if body.fault_mode != "OPERATIONAL":
        act["is_active"] = False
    return svc.get_snapshot()


@app.get("/api/simulation/presets")
def sim_presets() -> list:
    return SIMULATION_PRESETS


@app.post("/api/simulation/preset")
def sim_apply_preset(body: PresetRequest) -> dict:
    svc = _svc()
    preset = svc.sim_adapter.apply_preset(body.preset_id)
    if not preset:
        raise HTTPException(status_code=400, detail=f"Unknown preset: {body.preset_id}")
    # Avoid false transient rate-of-change alerts across intentional preset jumps
    svc.telemetry_history = [r for r in svc.telemetry_history if r.get("source") != "simulation"]
    svc.run_simulation_tick()
    return svc.get_snapshot()


# ---------- Intelligence & Explainability ----------
@app.get("/api/intelligence/metrics")
def model_metrics() -> dict:
    return _svc().classifier.metrics


@app.get("/api/intelligence/latest")
def latest_intelligence() -> dict:
    snap = _svc().get_snapshot()
    return {
        "prediction": snap["prediction"],
        "explanation": snap["explanation"],
        "sensor_health": snap["sensor_health"],
    }


@app.get("/api/intelligence/explanation")
def latest_explanation() -> dict:
    svc = _svc()
    return {"latest": svc.latest_explanation, "history": svc.explanation_history}


@app.post("/api/intelligence/predict")
def predict_now() -> dict:
    svc = _svc()
    snap = svc.get_snapshot()
    if not snap["latest_telemetry"]:
        raise HTTPException(status_code=400, detail="No telemetry available to classify.")
    return svc.process_telemetry(snap["latest_telemetry"], auto_act=False)


# ---------- Historical Intelligence ----------
@app.get("/api/events")
def list_events() -> list:
    return list(reversed(_svc().events[-60:]))


@app.get("/api/events/similar")
def similar_events() -> dict | None:
    dec = _svc().latest_decision
    return dec["historical_evaluation"] if dec else None


@app.get("/api/policies")
def list_policies() -> list:
    return _svc().policies


# ---------- Decisions & Actuators ----------
@app.post("/api/decisions/evaluate")
def eval_decision() -> dict:
    svc = _svc()
    snap = svc.get_snapshot()
    if not snap["latest_telemetry"]:
        raise HTTPException(status_code=400, detail="No telemetry available.")
    svc.process_telemetry(snap["latest_telemetry"], auto_act=False)
    return svc.get_snapshot()


@app.post("/api/decisions/approve")
def approve_decision(body: DecisionApprovalRequest) -> dict:
    svc = _svc()
    dec = svc.latest_decision
    if not dec or not dec.get("requires_human_approval"):
        raise HTTPException(status_code=400, detail="No pending approval decision.")
    dec["approval_status"] = "APPROVED" if body.approved else "REJECTED"
    if body.approved and dec.get("selected_actuator"):
        cmd = svc.execute_actuator(dec["selected_actuator"], "ACTIVATE", dec["id"], dec["event_id"])
        dec["executed"] = True
        dec["command_id"] = cmd["id"]
    return svc.get_snapshot()


@app.get("/api/actuators/status")
def actuator_status() -> dict:
    svc = _svc()
    return {"actuators": svc.actuators, "commands": svc.recent_commands[:25]}


@app.post("/api/actuators/command")
def actuator_command(body: ActuatorCommandRequest) -> dict:
    svc = _svc()
    try:
        svc.execute_actuator(body.actuator_id, body.action)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return svc.get_snapshot()


@app.get("/api/verification/latest")
def latest_verifications() -> list:
    return _svc().verifications[:25]


# ---------- Incident Reports & Notifications ----------
@app.get("/api/reports")
def list_reports() -> list:
    return _svc().reports[:40]


@app.get("/api/reports/{report_id}")
def get_report(report_id: str) -> dict:
    found = next((r for r in _svc().reports if r["id"] == report_id), None)
    if not found:
        raise HTTPException(status_code=404, detail="Report not found.")
    return found


@app.post("/api/reports/generate", status_code=201)
def gen_report(body: GenerateReportRequest) -> dict:
    return _svc().generate_report(body.event_id)


@app.get("/api/notifications")
def list_notifications() -> list:
    return _svc().notifications[:40]


@app.post("/api/notifications/test", status_code=201)
def test_notification(body: NotificationTestRequest) -> list:
    svc = _svc()
    recs = svc.notifier.maybe_emit(
        trigger_type="TEST_DISPATCH",
        severity="INFO",
        subject="XIoT Test Notification",
        message=body.message or "Operator test dispatch from XIoT Python backend.",
        dedupe_key=f"test-{len(svc.notifications)}",
        cooldown_seconds=0,
        recipient=str(svc.config["notifications_email_recipient"]),
    )
    svc.notifications = recs + svc.notifications[:39]
    sms_recipient = str(svc.config["notifications_sms_recipient"])
    if sms_recipient:
        sms_record = svc.notifier.send_sms(sms_recipient, recs[0]["message"])
        recs = recs + [sms_record]
        svc.notifications = recs + svc.notifications[:39]
    return recs


# ---------- Configuration ----------
@app.get("/api/config")
def get_config() -> dict:
    return _svc().config


@app.patch("/api/config")
def patch_config(body: dict) -> dict:
    svc = _svc()
    for key, val in body.items():
        if key in svc.config:
            svc.config[key] = val
    return svc.get_snapshot()
