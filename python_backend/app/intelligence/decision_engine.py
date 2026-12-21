"""Deterministic safety-first autonomous decision engine with structured trace."""

from __future__ import annotations

import uuid
from typing import Any, Dict, List


def evaluate_decision(
    reading: Dict[str, Any],
    prediction: Dict[str, Any],
    health_records: List[Dict[str, Any]],
    historical_eval: Dict[str, Any],
    policies: List[Dict[str, Any]],
    config: Dict[str, Any],
    event_id: str,
) -> Dict[str, Any]:
    pred_class = prediction["predicted_class"]
    avg_score = (
        round(sum(h["reliability_score"] for h in health_records) / len(health_records))
        if health_records
        else 0
    )
    faulty = [h["sensor_key"] for h in health_records if h["health_status"] in ("FAULTY", "DISCONNECTED")]

    policy = next((p for p in policies if p["event_class"] == pred_class), None)
    safety_checks = [
        {
            "rule": "Sensor Reliability Check",
            "status": "BLOCK" if faulty else "PASS",
            "detail": (
                f"Faulty/disconnected sensor(s): {', '.join(faulty)}."
                if faulty
                else f"All 7 sensors healthy (avg {avg_score}/100)."
            ),
        },
        {
            "rule": "LLM Isolation Rule",
            "status": "PASS",
            "detail": "Deterministic rules govern actuators; Gemini never executes commands.",
        },
    ]

    alternatives = []
    requires_approval = False
    approval_status = "NOT_REQUIRED"
    selected_actuator = None

    if pred_class == "NORMAL":
        decision_mode = "NO_ACTION_SAFETY_HOLD"
        action_label = "Continue Monitoring (Nominal)"
        explanation = "All sensors are healthy and readings are within normal baseline bounds. No action required."
    elif pred_class == "SENSOR_ANOMALY" or faulty:
        decision_mode = "NO_ACTION_SAFETY_HOLD"
        action_label = "Safety Hold — Inspect Sensor Integrity"
        explanation = "One or more sensors failed reliability checks. Holding automatic actuator commands until verified."
        alternatives.append(
            {
                "action_label": "Activate Ventilation Fan",
                "actuator_id": "ventilation_fan",
                "score_note": "Candidate suppressed",
                "rejected_reason": "Unsafe to trigger physical devices from untrusted sensor readings.",
            }
        )
    elif pred_class in ("FIRE_SUSPECTED", "CRITICAL_ENVIRONMENT") or (
        pred_class == "GAS_HAZARD" and config.get("require_approval_for_gas_hazard", True)
    ):
        decision_mode = "REQUEST_HUMAN_APPROVAL"
        selected_actuator = "alarm" if pred_class != "CRITICAL_ENVIRONMENT" else "ventilation_fan"
        requires_approval = True
        approval_status = "PENDING"
        action_label = f"Human Approval Required ({pred_class})"
        explanation = (
            f"{pred_class} requires explicit human authorization. "
            "Automatic ventilation is blocked because non-spark-rated fans can worsen gas or fire hazards."
        )
        safety_checks.append(
            {
                "rule": "Gas/Fire Ignition Hold",
                "status": "BLOCK",
                "detail": "Automatic fan startup blocked until operator approves.",
            }
        )
        alternatives.append(
            {
                "action_label": "Auto-Start Ventilation Fan",
                "actuator_id": "ventilation_fan",
                "score_note": "Blocked by safety policy",
                "rejected_reason": "Requires human approval during gas/fire emergencies.",
            }
        )
    elif historical_eval.get("can_reuse") and historical_eval.get("reusable_response"):
        decision_mode = "REUSE_HISTORICAL_POLICY"
        selected_actuator = historical_eval["reusable_response"]
        action_label = f"Reuse Proven Policy: Activate {selected_actuator.replace('_', ' ').title()}"
        explanation = (
            f"All 5 historical reuse gates passed ({historical_eval['similar_events_found']} similar verified events). "
            f"Reusing {selected_actuator}."
        )
    else:
        decision_mode = "NEW_POLICY_RECOMMENDATION"
        selected_actuator = policy["target_actuator"] if policy else None
        action_label = (
            f"Recommend: Activate {selected_actuator.replace('_', ' ').title()}"
            if selected_actuator
            else "Monitor & Escalate"
        )
        explanation = (
            f"Selected rule-based recommendation for {pred_class} because historical reuse did not meet all 5 gates."
        )

    return {
        "id": f"dec-{uuid.uuid4().hex[:10]}",
        "event_id": event_id,
        "telemetry_id": reading["id"],
        "timestamp": reading["timestamp"],
        "predicted_class": pred_class,
        "prediction_confidence": prediction["confidence"],
        "decision_mode": decision_mode,
        "selected_action_label": action_label,
        "selected_actuator": selected_actuator,
        "requires_human_approval": requires_approval,
        "approval_status": approval_status,
        "explainability_method": "structured_policy_trace",
        "historical_evaluation": historical_eval,
        "alternatives_considered": alternatives,
        "safety_checks": safety_checks,
        "sensor_reliability_summary": {
            "average_score": avg_score,
            "faulty_sensors": faulty,
            "unreliable_warning": bool(faulty),
        },
        "decision_explanation": explanation,
        "executed": False,
        "command_id": None,
        "policy_id": policy["id"] if policy else None,
    }
