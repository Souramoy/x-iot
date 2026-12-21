"""Actuator command dispatcher, before/after verification, and failure diagnosis."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List

from app.config import SENSOR_KEYS

EXPECTED_EFFECTS = {
    "ventilation_fan": "Gradual drop in temperature, raw MQ-135, and raw MQ-2 counts.",
    "cooling_system": "Gradual drop in ambient temperature toward 22°C.",
    "lighting": "Digital LDR light state shifts to Bright (True).",
    "alarm": "Audible alert active; no direct environmental sensor delta expected.",
}


def issue_command(
    actuator: Dict[str, Any],
    action: str,
    decision_id: str,
    event_id: str,
    device_id: str,
    mode: str,
) -> Dict[str, Any]:
    now_iso = datetime.now(timezone.utc).isoformat()
    is_simulated = mode == "simulation"
    actuator["last_command_at"] = now_iso

    if not is_simulated:
        status = "SIMULATION_ONLY_HOLD"
        ack = False
        note = "No physical relay is linked in Hardware Mode; command held safely."
    elif not actuator["installed"] or actuator["fault_mode"] == "NOT_INSTALLED":
        status = "BLOCKED_NOT_INSTALLED"
        ack = False
        note = "Actuator is marked not installed."
    elif actuator["fault_mode"] == "FAULTY":
        status = "BLOCKED_FAULTY"
        ack = False
        note = "Actuator reported internal fault."
    elif actuator["fault_mode"] == "UNRESPONSIVE":
        status = "UNRESPONSIVE"
        ack = False
        note = "Actuator did not respond within timeout."
    elif actuator["fault_mode"] == "COMMAND_NOT_ACKNOWLEDGED":
        status = "FAILED_ACK"
        ack = False
        note = "Command transmitted but no acknowledgement received."
    else:
        status = "EXECUTED"
        ack = True
        actuator["is_active"] = action == "ACTIVATE"
        note = f"Simulated {action.lower()} command acknowledged."

    cmd_id = f"cmd-{uuid.uuid4().hex[:10]}"
    actuator["last_acknowledged"] = ack
    actuator["last_command_id"] = cmd_id

    return {
        "id": cmd_id,
        "decision_id": decision_id,
        "event_id": event_id,
        "device_id": device_id,
        "actuator_id": actuator["id"],
        "action": action,
        "requested_at": now_iso,
        "acknowledged": ack,
        "acknowledgement_note": note,
        "is_simulated": is_simulated,
        "status": status,
    }


def start_verification(
    cmd: Dict[str, Any],
    before_reading: Dict[str, Any],
    health_records: List[Dict[str, Any]],
) -> Dict[str, Any]:
    sensor_health = (
        "FAULTY"
        if any(h["health_status"] in ("FAULTY", "DISCONNECTED") for h in health_records)
        else "HEALTHY"
    )
    diagnosis = []
    if cmd["status"] == "BLOCKED_NOT_INSTALLED":
        outcome = "RESPONSE_FAILED"
        diagnosis.append("Actuator is not installed.")
    elif cmd["status"] == "BLOCKED_FAULTY":
        outcome = "RESPONSE_FAILED"
        diagnosis.append("Actuator reported faulty status.")
    elif cmd["status"] in ("FAILED_ACK", "UNRESPONSIVE"):
        outcome = "VERIFICATION_INCONCLUSIVE"
        diagnosis.append("Command lacked acknowledgement; outcome cannot be confirmed.")
    elif cmd["status"] == "SIMULATION_ONLY_HOLD":
        outcome = "VERIFICATION_INCONCLUSIVE"
        diagnosis.append("No physical actuator is wired in Hardware Mode.")
    else:
        outcome = "PENDING"

    return {
        "id": f"ver-{uuid.uuid4().hex[:10]}",
        "command_id": cmd["id"],
        "decision_id": cmd["decision_id"],
        "event_id": cmd["event_id"],
        "actuator_id": cmd["actuator_id"],
        "started_at": cmd["requested_at"],
        "completed_at": None if outcome == "PENDING" else cmd["requested_at"],
        "elapsed_seconds": 0,
        "expected_effect": EXPECTED_EFFECTS.get(cmd["actuator_id"], "Monitor recovery."),
        "before_readings": {k: before_reading.get(k) for k in SENSOR_KEYS},
        "after_readings": None,
        "observed_deltas": {},
        "sensor_health_during_check": sensor_health,
        "outcome": outcome,
        "failure_diagnosis": diagnosis,
        "evidence_summary": (
            "Verification window open; monitoring gradual environmental delta."
            if outcome == "PENDING"
            else "; ".join(diagnosis)
        ),
        "is_simulated": cmd["is_simulated"],
    }


def update_verification(
    ver: Dict[str, Any],
    current_reading: Dict[str, Any],
    health_records: List[Dict[str, Any]],
) -> None:
    if ver["outcome"] != "PENDING":
        return

    started = datetime.fromisoformat(ver["started_at"])
    elapsed = int((datetime.now(timezone.utc) - started).total_seconds())
    ver["elapsed_seconds"] = max(0, elapsed)

    if any(h["health_status"] in ("FAULTY", "DISCONNECTED") for h in health_records):
        ver["sensor_health_during_check"] = "FAULTY"
        ver["outcome"] = "VERIFICATION_INCONCLUSIVE"
        ver["completed_at"] = current_reading["timestamp"]
        ver["failure_diagnosis"] = ["Sensor malfunction detected during verification window."]
        ver["evidence_summary"] = "Cannot trust before/after deltas while a sensor is faulty."
        return

    if elapsed < 4:
        return

    before = ver["before_readings"]
    deltas: Dict[str, str] = {}
    for k in ("temperature", "air_quality", "gas_level"):
        b = before.get(k)
        a = current_reading.get(k)
        if b is not None and a is not None:
            deltas[k] = f"{float(a) - float(b):+.1f}"
    ver["after_readings"] = {k: current_reading.get(k) for k in SENSOR_KEYS}
    ver["observed_deltas"] = deltas

    act = ver["actuator_id"]
    if act in ("ventilation_fan", "cooling_system"):
        t_diff = float(deltas.get("temperature", "0"))
        if t_diff <= -1.0:
            ver["outcome"] = "SUCCESSFULLY_VERIFIED"
            ver["completed_at"] = current_reading["timestamp"]
            ver["evidence_summary"] = f"Temperature dropped by {t_diff:.1f}°C after {elapsed}s."
        elif t_diff <= -0.3:
            ver["outcome"] = "PARTIALLY_SUCCESSFUL"
            ver["evidence_summary"] = f"Temperature trending down ({t_diff:.1f}°C after {elapsed}s)."
        elif elapsed >= 20:
            ver["outcome"] = "RESPONSE_FAILED"
            ver["completed_at"] = current_reading["timestamp"]
            ver["failure_diagnosis"] = ["Insufficient environmental improvement after 20s."]
            ver["evidence_summary"] = "No meaningful cooling delta detected."
    elif act == "lighting":
        if current_reading.get("light_level") is True:
            ver["outcome"] = "SUCCESSFULLY_VERIFIED"
            ver["completed_at"] = current_reading["timestamp"]
            ver["evidence_summary"] = "LDR state confirmed Bright after activating lighting."
    elif act == "alarm":
        ver["outcome"] = "SUCCESSFULLY_VERIFIED"
        ver["completed_at"] = current_reading["timestamp"]
        ver["evidence_summary"] = "Simulated safety alarm acknowledged active."
