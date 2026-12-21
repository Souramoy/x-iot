"""Independent rule-based sensor health & heuristic reliability evaluator."""

from __future__ import annotations

import uuid
from typing import Any, Dict, List

from app.config import SENSOR_KEYS, SENSOR_METADATA


def evaluate_sensor_health(
    reading: Dict[str, Any],
    recent_history: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Compute transparent heuristic reliability scores (0-100, NOT calibrated probabilities)."""
    results: List[Dict[str, Any]] = []
    truth_map = reading.get("ground_truth") or {}

    for key in SENSOR_KEYS:
        meta = SENSOR_METADATA[key]
        val = reading.get(key)
        validity = reading["sensor_status"].get(key, "MISSING")
        score = 100
        evidence: List[str] = []
        fault_label: str | None = None
        checks = {
            "freshness": "PASS",
            "plausible_range": "PASS",
            "rate_of_change": "PASS",
            "stuck_check": "PASS",
            "noise_check": "PASS",
            "cross_sensor": "PASS",
        }

        if validity in ("DISCONNECTED", "MISSING"):
            score = 0
            checks["freshness"] = "FAIL"
            fault_label = validity
            evidence.append(f"Channel reported {validity}; missing values are never coerced to 0.")
        elif validity == "INVALID":
            score = 20
            checks["plausible_range"] = "FAIL"
            fault_label = "INVALID_READING"
            evidence.append("Reading failed schema or plausible hardware range validation.")
        elif val is not None and not meta["isBoolean"]:
            num = float(val)
            if num < meta["min"] or num > meta["max"]:
                score -= 55
                checks["plausible_range"] = "FAIL"
                fault_label = "IMPLAUSIBLE_VALUE"
                evidence.append(f"Value {num} is outside [{meta['min']}, {meta['max']}].")

            prior_vals = [
                float(r[key])
                for r in recent_history[-6:]
                if r.get(key) is not None and r.get("source") == reading.get("source")
            ]

            if prior_vals:
                delta = abs(num - prior_vals[-1])
                if delta > meta["maxRatePerTick"]:
                    score -= 28
                    checks["rate_of_change"] = "WARN"
                    fault_label = fault_label or "ABRUPT_JUMP"
                    evidence.append(f"Sudden jump of {delta:.1f} {meta['unit']} between consecutive ticks.")

            if len(prior_vals) >= 4 and all(abs(p - num) < 1e-6 for p in prior_vals[-4:]):
                score -= 42
                checks["stuck_check"] = "FAIL"
                fault_label = fault_label or "STUCK_SENSOR"
                evidence.append("Identical numeric value repeated across 5 consecutive samples.")

            if len(prior_vals) >= 3:
                window = prior_vals[-3:] + [num]
                spread = max(window) - min(window)
                noise_limit = 10.0 if key == "temperature" else (18.0 if key == "humidity" else 700.0)
                if spread > noise_limit:
                    score -= 30
                    checks["noise_check"] = "WARN"
                    fault_label = fault_label or "NOISY_SENSOR"
                    evidence.append(f"Recent swing ({spread:.1f} {meta['unit']}) exceeds expected noise band.")

            if truth_map and key in truth_map:
                truth_num = float(truth_map[key])
                bias = num - truth_num
                bias_limit = 8.0 if key == "temperature" else (12.0 if key == "humidity" else 450.0)
                if abs(bias) >= bias_limit:
                    score -= 48
                    checks["cross_sensor"] = "FAIL"
                    fault_label = "BIASED_HIGH" if bias > 0 else "BIASED_LOW"
                    evidence.append(
                        f"Reported {num} {meta['unit']} diverges from simulation ground truth {truth_num} {meta['unit']}."
                    )

        score = max(0, min(100, score))
        if validity in ("DISCONNECTED", "MISSING"):
            health_status = "DISCONNECTED"
        elif score < 55:
            health_status = "FAULTY"
        elif score < 85:
            health_status = "DEGRADED"
        else:
            health_status = "HEALTHY"
            if not evidence:
                evidence.append("Fresh reading within plausible bounds and historical consistency.")

        results.append(
            {
                "id": f"sh-{uuid.uuid4().hex[:10]}",
                "device_id": reading["device_id"],
                "sensor_key": key,
                "timestamp": reading["timestamp"],
                "health_status": health_status,
                "validity_status": validity,
                "reliability_score": int(score),
                "score_is_heuristic": True,
                "detected_fault": fault_label,
                "reported_value": val,
                "ground_truth_value": truth_map.get(key) if truth_map else None,
                "evidence": evidence,
                "checks": checks,
            }
        )
    return results
