import unittest
from unittest.mock import Mock, patch

from app.intelligence.notifier import NotificationEngine
from app.services.pipeline import XiotPipelineService


class CriticalNotificationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.service = XiotPipelineService.__new__(XiotPipelineService)
        self.service.config = {
            "notifications_email_enabled": True,
            "notifications_email_recipient": "operator@example.com",
            "notification_cooldown_seconds": 120,
        }
        self.service.notifier = Mock()
        self.service.notifications = []
        self.service.notifier.maybe_emit.return_value = [{"delivery_status": "SIMULATED_DISPATCH"}]

    def test_critical_event_email_includes_evidence_and_guidance(self) -> None:
        reading = {
            "timestamp": "2026-12-21T12:00:00+00:00",
            "device_id": "sim_node_01",
            "source": "simulation",
            "temperature": 48.0,
            "humidity": 84.0,
            "gas_level": 3580.0,
            "air_quality": 3480.0,
            "motion": True,
            "light_level": False,
            "sound_level": True,
        }
        prediction = {"predicted_class": "CRITICAL_ENVIRONMENT", "confidence": 0.98}
        explanation = {
            "contributions": [
                {"feature": "temperature", "contribution": 0.48},
                {"feature": "gas_level", "contribution": 0.32},
            ]
        }
        health = [
            {
                "sensor_key": "temperature",
                "health_status": "HEALTHY",
                "reliability_score": 100,
                "detected_fault": None,
            }
        ]
        decision = {
            "selected_action_label": "Human Approval Required",
            "decision_explanation": "Operator approval is required.",
        }

        self.service._send_critical_environment_email(
            reading, prediction, explanation, health, decision, "ev-test"
        )

        kwargs = self.service.notifier.maybe_emit.call_args.kwargs
        self.assertEqual(kwargs["severity"], "CRITICAL")
        self.assertEqual(kwargs["event_id"], "ev-test")
        self.assertEqual(kwargs["recipient"], "operator@example.com")
        self.assertIn("Possible contributing factors", kwargs["message"])
        self.assertIn("temperature: contribution +0.4800", kwargs["message"])
        self.assertIn("MQ-2 gas (raw ADC; uncalibrated): 3580.0", kwargs["message"])
        self.assertIn("Recommended next steps", kwargs["message"])
        self.assertEqual(len(self.service.notifications), 1)

    def test_normal_event_or_disabled_email_does_not_dispatch(self) -> None:
        args = (
            {"timestamp": "2026-12-21T12:00:00+00:00", "device_id": "sim_node_01", "source": "simulation"},
            {"predicted_class": "NORMAL", "confidence": 0.99},
            {},
            [],
            {"selected_action_label": "Monitor", "decision_explanation": "Nominal."},
            "ev-normal",
        )
        self.service._send_critical_environment_email(*args)
        self.service.config["notifications_email_enabled"] = False
        self.service._send_critical_environment_email(*args[:1], {**args[1], "predicted_class": "CRITICAL_ENVIRONMENT"}, *args[2:])
        self.service.notifier.maybe_emit.assert_not_called()

    @patch("app.intelligence.notifier.SMTP_PASSWORD", "test-password")
    @patch("app.intelligence.notifier.SMTP_USER", "operator@example.com")
    @patch("app.intelligence.notifier.SMTP_FROM", "alerts@example.com")
    @patch("app.intelligence.notifier.SMTP_PORT", 587)
    @patch("app.intelligence.notifier.SMTP_HOST", "smtp.example.com")
    @patch("app.intelligence.notifier.smtplib.SMTP")
    def test_notification_engine_sends_email_via_smtp(self, smtp_class: Mock) -> None:
        smtp = smtp_class.return_value.__enter__.return_value
        records = NotificationEngine().maybe_emit(
            trigger_type="CRITICAL_ENVIRONMENT",
            severity="CRITICAL",
            subject="XIoT CRITICAL ALERT",
            message="Event details and recommended actions.",
            dedupe_key="critical:device:CRITICAL_ENVIRONMENT",
            recipient="operator@example.com",
        )

        self.assertEqual(records[0]["delivery_status"], "DELIVERED")
        email = smtp.send_message.call_args.args[0]
        self.assertEqual(email["To"], "operator@example.com")
        self.assertIn("Event details and recommended actions.", email.get_content())


if __name__ == "__main__":
    unittest.main()
