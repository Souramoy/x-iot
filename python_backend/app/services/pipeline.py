"""Shared XIoT pipeline orchestrator for Simulation Mode and Hardware Mode."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from app.adapters.hardware_adapter import HardwareAdapter
from app.adapters.simulation_adapter import SIMULATION_PRESETS, SimulationAdapter
from app.config import (
    GEMINI_API_KEY,
    HARDWARE_API_URL,
    HARDWARE_DEVICE_ID,
    HARDWARE_POLL_INTERVAL_MS,
    INGEST_KEY,
    READ_KEY,
    SMTP_HOST,
    SMTP_PASSWORD,
    SMTP_USER,
    TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN,
    TWILIO_FROM_NUMBER,
)
from app.database import SessionLocal
from app.intelligence.classifier import SklearnEnvironmentalClassifier
from app.intelligence.decision_engine import evaluate_decision
from app.intelligence.historical import evaluate_historical_reuse
from app.intelligence.notifier import NotificationEngine
from app.intelligence.reporter import generate_incident_report
from app.intelligence.sensor_health import evaluate_sensor_health
from app.intelligence.shap_explainer import RealTreeShapExplainer
from app.intelligence.verification import issue_command, start_verification, update_verification
from app.models import (
    EnvironmentalEventModel,
    IncidentReportModel,
    TelemetryReadingModel,
)


class XiotPipelineService:
    def __init__(self) -> None:
        self.sim_adapter = SimulationAdapter()
        self.hw_adapter = HardwareAdapter()
        self.classifier = SklearnEnvironmentalClassifier()
        self.explainer = RealTreeShapExplainer(self.classifier)
        self.notifier = NotificationEngine()

        self.config: Dict[str, Any] = {
            "operating_mode": "simulation",
            "simulation_interval_ms": 2000,
            "historical_similarity_threshold": 7,
            "historical_min_similarity_score": 0.72,
            "notification_cooldown_seconds": 120,
            "notifications_email_enabled": True,
            "notifications_sms_enabled": True,
            "notifications_email_recipient": "souramoys@gmail.com",
            "notifications_sms_recipient": "+918536086205",
            "auto_execute_safe_policies": True,
            "require_approval_for_gas_hazard": True,
            "hardware_device_id": HARDWARE_DEVICE_ID,
            "hardware_poll_interval_ms": HARDWARE_POLL_INTERVAL_MS,
            "stale_data_threshold_seconds": 15,
            "model_version": self.classifier.model_version,
        }

        self.telemetry_history: List[Dict[str, Any]] = []
        self.sensor_health: List[Dict[str, Any]] = []
        self.latest_prediction: Dict[str, Any] | None = None
        self.latest_explanation: Dict[str, Any] | None = None
        self.explanation_history: List[Dict[str, Any]] = []
        self.latest_decision: Dict[str, Any] | None = None
        self.recent_commands: List[Dict[str, Any]] = []
        self.verifications: List[Dict[str, Any]] = []
        self.reports: List[Dict[str, Any]] = []
        self.notifications: List[Dict[str, Any]] = []
        self.policies: List[Dict[str, Any]] = self._seed_policies()
        self.actuators: List[Dict[str, Any]] = self._seed_actuators()
        self.events: List[Dict[str, Any]] = self._seed_demo_events()

        # Run one nominal tick so the dashboard boots populated
        self.run_simulation_tick()

    def _send_critical_environment_email(
        self,
        reading: Dict[str, Any],
        prediction: Dict[str, Any],
        explanation: Dict[str, Any],
        health: List[Dict[str, Any]],
        decision: Dict[str, Any],
        event_id: str,
    ) -> None:
        event_class = prediction["predicted_class"]
        if (
            event_class not in {"CRITICAL_ENVIRONMENT", "FIRE_SUSPECTED", "GAS_HAZARD"}
            or not self.config["notifications_email_enabled"]
        ):
            return

        sensor_labels = {
            "temperature": "Temperature (°C)",
            "humidity": "Humidity (% RH)",
            "gas_level": "MQ-2 gas (raw ADC; uncalibrated)",
            "air_quality": "MQ-135 air quality (raw ADC; uncalibrated)",
            "motion": "PIR motion",
            "light_level": "LDR light",
            "sound_level": "LM393 sound",
        }
        readings = "\n".join(
            f"- {sensor_labels[key]}: "
            f"{reading[key] if reading.get(key) is not None else 'MISSING'}"
            for key in sensor_labels
        )
        top_features = explanation.get("contributions", [])[:3]
        possible_reasons = (
            "\n".join(
                f"- {item['feature']}: contribution {item['contribution']:+.4f}"
                for item in top_features
            )
            or explanation.get("explanation_text", "No feature attribution available.")
        )
        unhealthy = [item for item in health if item["health_status"] != "HEALTHY"]
        sensor_findings = (
            "\n".join(
                f"- {item['sensor_key']}: {item['health_status']} "
                f"({item.get('detected_fault') or 'warning'}, {item['reliability_score']}/100)"
                for item in unhealthy
            )
            or "No sensor health faults were flagged."
        )

        if event_class in {"FIRE_SUSPECTED", "GAS_HAZARD"}:
            next_steps = (
                "Treat this as a possible fire/gas hazard: follow your site emergency procedure, "
                "move people to safety, and contact emergency responders if danger is present. "
                "Do not operate switches or start ventilation equipment until a qualified person "
                "has assessed the area; automatic ventilation is held for human approval."
            )
        else:
            next_steps = (
                "Treat this as a critical environmental warning: follow site safety procedures, "
                "verify the readings and sensor health from a safe location, and obtain operator "
                "approval before activating equipment."
            )

        message = "\n".join(
            [
                f"Critical XIoT environmental alert: {event_class}",
                f"Event ID: {event_id}",
                f"Time: {reading['timestamp']}",
                f"Device: {reading['device_id']} ({reading['source']})",
                f"Model confidence: {prediction['confidence']:.1%}",
                "",
                "Reported readings:",
                readings,
                "",
                "Possible contributing factors (model attribution, not confirmed physical causes):",
                possible_reasons,
                "",
                "Sensor health:",
                sensor_findings,
                "",
                f"System decision: {decision['selected_action_label']}",
                f"Decision details: {decision['decision_explanation']}",
                "",
                "Recommended next steps:",
                next_steps,
            ]
        )
        records = self.notifier.maybe_emit(
            trigger_type=event_class,
            severity="CRITICAL",
            subject=f"XIoT CRITICAL ALERT: {event_class}",
            message=message,
            dedupe_key=f"critical:{reading['device_id']}:{event_class}",
            cooldown_seconds=max(5, int(self.config["notification_cooldown_seconds"])),
            event_id=event_id,
            recipient=str(self.config["notifications_email_recipient"]),
        )
        self.notifications = records + self.notifications[: 40 - len(records)]

    def _seed_actuators(self) -> List[Dict[str, Any]]:
        return [
            {
                "id": "ventilation_fan",
                "name": "Ventilation Fan",
                "description": "Exhaust fan for temperature & air quality recovery.",
                "installed": True,
                "operational_status": "OPERATIONAL",
                "fault_mode": "OPERATIONAL",
                "is_active": False,
                "is_simulated": True,
                "response_delay_sec": 2,
                "last_command_at": None,
                "last_acknowledged": None,
                "last_command_id": None,
            },
            {
                "id": "cooling_system",
                "name": "Cooling System",
                "description": "HVAC auxiliary chiller for persistent high temperatures.",
                "installed": True,
                "operational_status": "OPERATIONAL",
                "fault_mode": "OPERATIONAL",
                "is_active": False,
                "is_simulated": True,
                "response_delay_sec": 3,
                "last_command_at": None,
                "last_acknowledged": None,
                "last_command_id": None,
            },
            {
                "id": "lighting",
                "name": "Zone Lighting",
                "description": "Smart room relay triggered on low-light occupancy.",
                "installed": True,
                "operational_status": "OPERATIONAL",
                "fault_mode": "OPERATIONAL",
                "is_active": False,
                "is_simulated": True,
                "response_delay_sec": 1,
                "last_command_at": None,
                "last_acknowledged": None,
                "last_command_id": None,
            },
            {
                "id": "alarm",
                "name": "Safety Alarm",
                "description": "Audible hazard warning siren for gas or fire events.",
                "installed": True,
                "operational_status": "OPERATIONAL",
                "fault_mode": "OPERATIONAL",
                "is_active": False,
                "is_simulated": True,
                "response_delay_sec": 1,
                "last_command_at": None,
                "last_acknowledged": None,
                "last_command_id": None,
            },
        ]

    def _seed_policies(self) -> List[Dict[str, Any]]:
        return [
            {
                "id": "pol-temp",
                "event_class": "TEMPERATURE_HAZARD",
                "name": "Thermal Ventilation Policy",
                "target_actuator": "ventilation_fan",
                "action_mode": "AUTO_ELIGIBLE",
                "safety_constraints": ["Sensors healthy", "Historical reuse >= 7 verified events"],
                "description": "Activate ventilation fan when ambient temperature exceeds nominal range.",
                "success_count": 8,
                "failure_count": 0,
                "last_used_at": None,
            },
            {
                "id": "pol-aq",
                "event_class": "POOR_AIR_QUALITY",
                "name": "Air Exchange Policy",
                "target_actuator": "ventilation_fan",
                "action_mode": "AUTO_ELIGIBLE",
                "safety_constraints": ["Raw MQ-135 elevated", "MQ-2 below gas hazard band"],
                "description": "Increase airflow to disperse stale indoor air.",
                "success_count": 3,
                "failure_count": 0,
                "last_used_at": None,
            },
            {
                "id": "pol-light",
                "event_class": "LOW_LIGHT",
                "name": "Zone Lighting Policy",
                "target_actuator": "lighting",
                "action_mode": "AUTO_ELIGIBLE",
                "safety_constraints": ["LDR state is Dark"],
                "description": "Enable zone lighting when room drops dark.",
                "success_count": 2,
                "failure_count": 0,
                "last_used_at": None,
            },
            {
                "id": "pol-gas",
                "event_class": "GAS_HAZARD",
                "name": "Gas Safety Hold Policy",
                "target_actuator": "alarm",
                "action_mode": "REQUIRE_APPROVAL",
                "safety_constraints": ["Block auto ventilation", "Require human approval"],
                "description": "Pause automatic fan startup and wait for operator confirmation.",
                "success_count": 0,
                "failure_count": 0,
                "last_used_at": None,
            },
            {
                "id": "pol-fire",
                "event_class": "FIRE_SUSPECTED",
                "name": "Fire Emergency Hold Policy",
                "target_actuator": "alarm",
                "action_mode": "REQUIRE_APPROVAL",
                "safety_constraints": ["Block auto fan", "Escalate immediately"],
                "description": "Hold ventilation and alert operator for suspected fire.",
                "success_count": 0,
                "failure_count": 0,
                "last_used_at": None,
            },
        ]

    def _seed_demo_events(self) -> List[Dict[str, Any]]:
        now = datetime.now(timezone.utc)
        seeded = []
        for idx in range(8):
            ts = (now - timedelta(hours=idx + 1)).isoformat()
            seeded.append(
                {
                    "id": f"ev-seed-temp-{idx + 1}",
                    "device_id": "sim_node_01",
                    "source": "simulation",
                    "event_type": "TEMPERATURE_HAZARD",
                    "timestamp": ts,
                    "telemetry_snapshot": {
                        "temperature": 35.5 + (idx * 0.25),
                        "humidity": 43.0 + (idx % 4),
                        "gas_level": 510 + (idx * 10),
                        "air_quality": 470 + (idx * 12),
                        "motion": True,
                        "light_level": True,
                        "sound_level": False,
                    },
                    "sensor_health_avg": 97,
                    "prediction_confidence": 0.96,
                    "shap_top_feature": "temperature",
                    "recommended_response": "Activate Ventilation Fan",
                    "executed_response": "ventilation_fan",
                    "verification_outcome": "SUCCESSFULLY_VERIFIED",
                    "final_status": "RESOLVED",
                    "is_seed_demo": True,
                    "notes": "Seeded simulated demonstration event for 5-gate historical reuse.",
                }
            )
        return seeded

    def _persist_telemetry_and_event(self, reading: Dict[str, Any], event: Dict[str, Any] | None) -> None:
        """Persist readings and non-normal events into SQLAlchemy (SQLite/PostgreSQL)."""
        db = SessionLocal()
        try:
            db.add(
                TelemetryReadingModel(
                    id=reading["id"],
                    device_id=reading["device_id"],
                    source=reading["source"],
                    timestamp=datetime.fromisoformat(reading["timestamp"]),
                    temperature=reading.get("temperature"),
                    humidity=reading.get("humidity"),
                    gas_level=reading.get("gas_level"),
                    air_quality=reading.get("air_quality"),
                    motion=reading.get("motion"),
                    light_level=reading.get("light_level"),
                    sound_level=reading.get("sound_level"),
                    sensor_status=reading["sensor_status"],
                    ground_truth=reading.get("ground_truth"),
                    injected_faults=reading.get("injected_faults"),
                    metadata_json=reading.get("metadata"),
                )
            )
            if event is not None:
                db.add(
                    EnvironmentalEventModel(
                        id=event["id"],
                        device_id=event["device_id"],
                        source=event["source"],
                        event_type=event["event_type"],
                        timestamp=datetime.fromisoformat(event["timestamp"]),
                        telemetry_snapshot=event["telemetry_snapshot"],
                        sensor_health_avg=event["sensor_health_avg"],
                        prediction_confidence=event["prediction_confidence"],
                        shap_top_feature=event["shap_top_feature"],
                        recommended_response=event["recommended_response"],
                        executed_response=event["executed_response"],
                        verification_outcome=event["verification_outcome"],
                        final_status=event["final_status"],
                        notes=event["notes"],
                    )
                )
            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()

    def process_telemetry(self, reading: Dict[str, Any], auto_act: bool = True) -> Dict[str, Any]:
        health = evaluate_sensor_health(reading, self.telemetry_history)
        prediction, df_row = self.classifier.predict(reading, health)
        explanation = self.explainer.explain(reading, prediction, df_row, health)

        hist_eval = evaluate_historical_reuse(
            reading=reading,
            predicted_class=prediction["predicted_class"],
            health_records=health,
            past_events=self.events,
            threshold_required=int(self.config["historical_similarity_threshold"]),
            min_similarity_score=float(self.config["historical_min_similarity_score"]),
            require_approval_for_gas=bool(self.config["require_approval_for_gas_hazard"]),
        )

        event_id = f"ev-{uuid.uuid4().hex[:10]}"
        decision = evaluate_decision(
            reading=reading,
            prediction=prediction,
            health_records=health,
            historical_eval=hist_eval,
            policies=self.policies,
            config=self.config,
            event_id=event_id,
        )

        created_event = None
        if prediction["predicted_class"] != "NORMAL":
            avg_h = round(sum(h["reliability_score"] for h in health) / len(health)) if health else 0
            created_event = {
                "id": event_id,
                "device_id": reading["device_id"],
                "source": reading["source"],
                "event_type": prediction["predicted_class"],
                "timestamp": reading["timestamp"],
                "telemetry_snapshot": {k: reading.get(k) for k in ("temperature", "humidity", "gas_level", "air_quality", "motion", "light_level", "sound_level")},
                "sensor_health_avg": avg_h,
                "prediction_confidence": prediction["confidence"],
                "shap_top_feature": explanation["contributions"][0]["feature"],
                "recommended_response": decision["selected_action_label"],
                "executed_response": "NONE",
                "verification_outcome": "PENDING",
                "final_status": "AWAITING_APPROVAL" if decision["requires_human_approval"] else "ACTIVE",
                "notes": decision["decision_explanation"],
            }
            self.events.append(created_event)
            self._send_critical_environment_email(
                reading=reading,
                prediction=prediction,
                explanation=explanation,
                health=health,
                decision=decision,
                event_id=event_id,
            )

            if (
                auto_act
                and self.config["auto_execute_safe_policies"]
                and decision["decision_mode"] == "REUSE_HISTORICAL_POLICY"
                and decision["selected_actuator"]
                and self.config["operating_mode"] == "simulation"
            ):
                cmd = self.execute_actuator(decision["selected_actuator"], "ACTIVATE", decision["id"], event_id)
                decision["executed"] = True
                decision["command_id"] = cmd["id"]
                created_event["executed_response"] = decision["selected_actuator"]

        self.telemetry_history.append(reading)
        self.telemetry_history = self.telemetry_history[-120:]
        self.sensor_health = health
        self.latest_prediction = prediction
        self.latest_explanation = explanation
        self.explanation_history = [explanation] + self.explanation_history[:19]
        self.latest_decision = decision

        for ver in self.verifications:
            update_verification(ver, reading, health)

        self._persist_telemetry_and_event(reading, created_event)
        return {
            "telemetry": reading,
            "sensor_health": health,
            "prediction": prediction,
            "explanation": explanation,
            "decision": decision,
        }

    def run_simulation_tick(self) -> Dict[str, Any]:
        active = [a["id"] for a in self.actuators if a["is_active"]]
        self.sim_adapter.apply_actuator_physics(active)
        reading = self.sim_adapter.next_reading()
        return self.process_telemetry(reading, auto_act=True)

    def execute_actuator(
        self,
        actuator_id: str,
        action: str = "ACTIVATE",
        decision_id: str = "manual",
        event_id: str = "manual",
    ) -> Dict[str, Any]:
        act = next((a for a in self.actuators if a["id"] == actuator_id), None)
        if not act:
            raise ValueError(f"Unknown actuator: {actuator_id}")
        latest = self.telemetry_history[-1] if self.telemetry_history else self.sim_adapter.next_reading()
        cmd = issue_command(act, action, decision_id, event_id, latest["device_id"], self.config["operating_mode"])
        self.recent_commands.insert(0, cmd)
        self.recent_commands = self.recent_commands[:40]
        ver = start_verification(cmd, latest, self.sensor_health)
        self.verifications.insert(0, ver)
        self.verifications = self.verifications[:40]
        return cmd

    def generate_report(self, event_id: str | None = None) -> Dict[str, Any]:
        evidence = {
            "telemetry": self.telemetry_history[-1] if self.telemetry_history else None,
            "sensor_health": self.sensor_health,
            "prediction": self.latest_prediction,
            "explanation": self.latest_explanation,
            "decision": self.latest_decision,
            "verification": self.verifications[0] if self.verifications else None,
        }
        report = generate_incident_report(evidence)
        if event_id:
            report["event_id"] = event_id
        self.reports.insert(0, report)
        self.reports = self.reports[:40]

        db = SessionLocal()
        try:
            db.add(
                IncidentReportModel(
                    id=report["id"],
                    incident_id=report["incident_id"],
                    event_id=report["event_id"],
                    created_at=datetime.fromisoformat(report["created_at"]),
                    generator=report["generator"],
                    status=report["status"],
                    event_classification=report["event_classification"],
                    payload=report,
                )
            )
            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()
        return report

    def get_snapshot(self) -> Dict[str, Any]:
        mode = self.config["operating_mode"]
        hw_status = self.hw_adapter.get_status(int(self.config["stale_data_threshold_seconds"]))
        latest = self.telemetry_history[-1] if (mode == "simulation" and self.telemetry_history) else hw_status["latest_telemetry"]
        return {
            "mode": mode,
            "simulation": self.sim_adapter.status_snapshot(),
            "hardware": hw_status,
            "latest_telemetry": latest,
            "telemetry_history": self.telemetry_history[-60:] if mode == "simulation" else self.hw_adapter.get_history(limit=60),
            "sensor_health": self.sensor_health if latest else [],
            "prediction": self.latest_prediction if latest else None,
            "explanation": self.latest_explanation if latest else None,
            "decision": self.latest_decision if latest else None,
            "actuators": self.actuators,
            "recent_commands": self.recent_commands[:25],
            "verifications": self.verifications[:25],
            "events": list(reversed(self.events[-60:])),
            "policies": self.policies,
            "reports": self.reports[:40],
            "notifications": self.notifications[:40],
            "config": self.config,
            "integrations": {
                "gemini_configured": bool(GEMINI_API_KEY),
                "hardware_api_configured": bool(HARDWARE_API_URL),
                "smtp_configured": bool(SMTP_HOST and SMTP_USER and SMTP_PASSWORD),
                "sms_configured": bool(TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER),
                "ingest_key_configured": bool(INGEST_KEY),
                "read_key_configured": bool(READ_KEY),
            },
        }
