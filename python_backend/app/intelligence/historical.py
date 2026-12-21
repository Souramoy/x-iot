"""Historical event similarity matching and 5-gate response reuse evaluator."""

from __future__ import annotations

from typing import Any, Dict, List

from app.config import SENSOR_KEYS

FEATURE_RANGES = {
    "temperature": 90.0,
    "humidity": 100.0,
    "gas_level": 4095.0,
    "air_quality": 4095.0,
    "motion": 1.0,
    "light_level": 1.0,
    "sound_level": 1.0,
}

FEATURE_WEIGHTS = {
    "temperature": 0.24,
    "humidity": 0.14,
    "gas_level": 0.24,
    "air_quality": 0.20,
    "motion": 0.06,
    "light_level": 0.06,
    "sound_level": 0.06,
}


def compute_similarity(current: Dict[str, Any], past: Dict[str, Any]) -> float:
    weighted_sum = 0.0
    total_weight = 0.0
    for key in SENSOR_KEYS:
        a = current.get(key)
        b = past.get(key)
        if a is None or b is None:
            continue
        fa = 1.0 if a is True else (0.0 if a is False else float(a))
        fb = 1.0 if b is True else (0.0 if b is False else float(b))
        dist = min(1.0, abs(fa - fb) / FEATURE_RANGES[key])
        weighted_sum += FEATURE_WEIGHTS[key] * (1.0 - dist)
        total_weight += FEATURE_WEIGHTS[key]
    return round(weighted_sum / total_weight, 4) if total_weight else 0.0


def evaluate_historical_reuse(
    reading: Dict[str, Any],
    predicted_class: str,
    health_records: List[Dict[str, Any]],
    past_events: List[Dict[str, Any]],
    threshold_required: int = 7,
    min_similarity_score: float = 0.72,
    require_approval_for_gas: bool = True,
) -> Dict[str, Any]:
    """Check all 5 gates before permitting reuse of a previous successful response."""
    avg_health = (
        round(sum(h["reliability_score"] for h in health_records) / len(health_records))
        if health_records
        else 0
    )

    matches = []
    for ev in past_events:
        if ev.get("event_type") != predicted_class:
            continue
        snap = ev.get("telemetry_snapshot") or {}
        score = compute_similarity(reading, snap)
        if score >= min_similarity_score:
            matches.append(
                {
                    "event_id": ev["id"],
                    "event_type": ev["event_type"],
                    "timestamp": ev["timestamp"],
                    "similarity_score": score,
                    "response_used": ev.get("executed_response", "NONE"),
                    "verification_outcome": ev.get("verification_outcome", "PENDING"),
                    "sensor_reliability_avg": ev.get("sensor_health_avg", 0),
                    "summary": ev.get("notes", ""),
                }
            )

    matches.sort(key=lambda m: m["similarity_score"], reverse=True)
    successful = [
        m
        for m in matches
        if m["verification_outcome"] in ("SUCCESSFULLY_VERIFIED", "PARTIALLY_SUCCESSFUL")
        and m["response_used"] not in ("NONE", "HUMAN_APPROVAL", None)
    ]

    avg_sim = round(sum(m["similarity_score"] for m in matches) / len(matches), 4) if matches else 0.0
    candidate_response = successful[0]["response_used"] if successful else None

    safety_ok = predicted_class not in ("FIRE_SUSPECTED", "CRITICAL_ENVIRONMENT", "SENSOR_ANOMALY")
    if predicted_class == "GAS_HAZARD" and require_approval_for_gas:
        safety_ok = False

    gates = [
        {
            "gate": "Minimum Event Count",
            "passed": len(matches) >= threshold_required,
            "detail": f"Found {len(matches)} similar events (requires {threshold_required}).",
        },
        {
            "gate": "Similarity Threshold",
            "passed": len(matches) > 0 and avg_sim >= min_similarity_score,
            "detail": f"Average similarity {avg_sim * 100:.1f}% (min {min_similarity_score * 100:.0f}%).",
        },
        {
            "gate": "Prior Verified Success",
            "passed": len(successful) >= min(threshold_required, 5) and candidate_response is not None,
            "detail": f"{len(successful)} prior similar event(s) had verified successful responses.",
        },
        {
            "gate": "Sensor Reliability Gate",
            "passed": avg_health >= 75 and all(h["health_status"] not in ("FAULTY", "DISCONNECTED") for h in health_records),
            "detail": f"Current average sensor reliability is {avg_health}/100.",
        },
        {
            "gate": "Safety Policy Gate",
            "passed": safety_ok,
            "detail": (
                "Event class allows automatic reuse."
                if safety_ok
                else f"{predicted_class} is blocked from automatic reuse by safety constraints."
            ),
        },
    ]

    can_reuse = all(g["passed"] for g in gates)
    reason = (
        f"All 5 gates passed ({len(matches)} matches, avg similarity {avg_sim * 100:.1f}%). Reusing {candidate_response}."
        if can_reuse
        else "Reuse rejected — " + "; ".join(g["gate"] for g in gates if not g["passed"]) + "."
    )

    return {
        "threshold_required": threshold_required,
        "similar_events_found": len(matches),
        "successful_similar_count": len(successful),
        "avg_similarity": avg_sim,
        "reusable_response": candidate_response if can_reuse else None,
        "can_reuse": can_reuse,
        "reason": reason,
        "gate_checks": gates,
        "matches": matches[:10],
    }
