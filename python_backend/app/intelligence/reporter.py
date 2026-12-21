"""15-section structured incident reporter with optional Gemini API summarization."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict

from app.config import GEMINI_API_KEY


def generate_incident_report(evidence: Dict[str, Any]) -> Dict[str, Any]:
    """Generate a grounded 15-section incident report using Gemini if configured, else deterministic template."""
    now = datetime.now(timezone.utc)
    incident_id = f"INC-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:4].upper()}"

    pred = evidence.get("prediction") or {}
    expl = evidence.get("explanation") or {}
    dec = evidence.get("decision") or {}
    ver = evidence.get("verification") or {}
    reading = evidence.get("telemetry") or {}
    health = evidence.get("sensor_health") or []

    unhealthy = [h for h in health if h["health_status"] != "HEALTHY"]
    hist = dec.get("historical_evaluation") or {}

    sections = {
        "incident_id": incident_id,
        "date_and_time": now.isoformat(),
        "event_classification": f"{pred.get('predicted_class', 'UNKNOWN')} ({pred.get('confidence', 0) * 100:.1f}% confidence, {pred.get('model_version', 'n/a')})",
        "environmental_readings": json.dumps(
            {k: reading.get(k) for k in ("temperature", "humidity", "gas_level", "air_quality", "motion", "light_level", "sound_level")},
            indent=2,
        ),
        "sensor_health": (
            "All 7 sensors healthy."
            if not unhealthy
            else "; ".join(f"{h['sensor_key']}: {h['health_status']} ({h['reliability_score']}/100)" for h in unhealthy)
        ),
        "ml_prediction": f"Predicted {pred.get('predicted_class')} using {pred.get('model_name')} (synthetic validation basis).",
        "shap_explanation": f"{expl.get('explanation_text', 'n/a')} {expl.get('causality_disclaimer', '')}",
        "historical_event_comparison": hist.get("reason", "No historical evaluation available."),
        "selected_response": dec.get("selected_action_label", "No decision evaluated."),
        "decision_explanation": dec.get("decision_explanation", "n/a"),
        "actuator_command": ver.get("actuator_id") or dec.get("selected_actuator") or "None",
        "response_verification": f"Outcome: {ver.get('outcome', 'PENDING')}. {ver.get('evidence_summary', '')}",
        "failure_diagnosis": "; ".join(ver.get("failure_diagnosis") or []) or "None required.",
        "final_system_status": ver.get("outcome", "ACTIVE"),
        "recommended_next_steps": (
            "Review human-approval hold in Autonomous Decisions before dispatching equipment."
            if dec.get("requires_human_approval")
            else "Continue monitoring telemetry and verify recovery."
        ),
    }

    generator = "deterministic_fallback"
    generator_note = "Structured deterministic template (set GEMINI_API_KEY for AI prose summary)."
    status = "LLM_FALLBACK"
    narrative = (
        f"Incident {incident_id} classified as {pred.get('predicted_class', 'UNKNOWN')}. "
        f"{expl.get('explanation_text', '')} Action: {dec.get('selected_action_label', 'n/a')}. "
        f"Verification: {ver.get('outcome', 'PENDING')}."
    )

    if GEMINI_API_KEY:
        try:
            from google import genai  # type: ignore

            client = genai.Client(api_key=GEMINI_API_KEY)
            prompt = (
                "Write a concise 3-sentence plain-English incident summary strictly from these verified JSON facts. "
                "Do not invent any sensor value, probability, or hardware action.\n\n"
                + json.dumps(sections)
            )
            interaction = client.interactions.create(
                model="gemini-3.5-flash-lite",
                input=prompt,
                store=False,
            )
            output_text = getattr(interaction, "output_text", None)
            if output_text:
                narrative = output_text.strip()
                generator = "gemini-3.5-flash-lite"
                generator_note = "Generated server-side via Gemini Interactions API from structured evidence."
                status = "FINAL"
        except Exception as exc:  # pragma: no cover
            generator_note = f"Gemini unavailable ({exc}); used deterministic fallback."

    return {
        "id": f"rep-{uuid.uuid4().hex[:10]}",
        "incident_id": incident_id,
        "event_id": dec.get("event_id") or "ev-manual",
        "created_at": now.isoformat(),
        "generator": generator,
        "generator_note": generator_note,
        "status": status,
        "event_classification": pred.get("predicted_class", "NORMAL"),
        "final_system_status": sections["final_system_status"],
        "narrative_summary": narrative,
        "sections": sections,
        "structured_evidence": evidence,
    }
