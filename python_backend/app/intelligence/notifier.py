"""Event-driven notification dispatcher with cooldown and duplicate suppression."""

from __future__ import annotations

import smtplib
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Dict, List

import httpx

from app.config import (
    SMTP_FROM,
    SMTP_HOST,
    SMTP_PASSWORD,
    SMTP_PORT,
    SMTP_USER,
    TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN,
    TWILIO_CONTENT_SID,
    TWILIO_FROM_NUMBER,
    TWILIO_MESSAGING_SERVICE_SID,
)


class NotificationEngine:
    def __init__(self) -> None:
        self._last_sent_by_key: Dict[str, datetime] = {}

    def send_sms(self, recipient: str, message: str) -> Dict:
        now = datetime.now(timezone.utc)
        record = {
            "id": f"ntf-{uuid.uuid4().hex[:10]}",
            "timestamp": now.isoformat(),
            "trigger_type": "TEST_DISPATCH",
            "severity": "INFO",
            "channel": "SMS",
            "recipient": recipient,
            "subject": "XIoT Test Notification",
            "message": message,
            "delivery_status": "NOT_CONFIGURED",
            "event_id": None,
            "retry_count": 0,
        }
        if not (TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER and recipient):
            return record

        try:
            url = f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_ACCOUNT_SID}/Messages.json"
            data = {"To": recipient, "Body": message}
            if TWILIO_MESSAGING_SERVICE_SID:
                data["MessagingServiceSid"] = TWILIO_MESSAGING_SERVICE_SID
            elif TWILIO_FROM_NUMBER:
                data["From"] = TWILIO_FROM_NUMBER
            if TWILIO_CONTENT_SID:
                data.pop("Body", None)
                data["ContentSid"] = TWILIO_CONTENT_SID
                data["ContentVariables"] = '{"1":"XIoT"}'
            response = httpx.post(
                url,
                auth=(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN),
                data=data,
                timeout=15,
            )
            response.raise_for_status()
            record["delivery_status"] = "DELIVERED"
        except Exception as exc:
            provider_detail = ""
            if isinstance(exc, httpx.HTTPStatusError):
                try:
                    error = exc.response.json()
                    provider_detail = f": {error.get('code', '')} {error.get('message', '')}".strip()
                except Exception:
                    provider_detail = f": HTTP {exc.response.status_code}"
            record["delivery_status"] = f"PROVIDER_FAILED: {type(exc).__name__}{provider_detail}"
        return record

    def maybe_emit(
        self,
        trigger_type: str,
        severity: str,
        subject: str,
        message: str,
        dedupe_key: str,
        cooldown_seconds: int = 120,
        event_id: str | None = None,
        recipient: str = "operator@example.local",
    ) -> List[Dict]:
        now = datetime.now(timezone.utc)
        last = self._last_sent_by_key.get(dedupe_key)
        suppressed = last is not None and (now - last).total_seconds() < cooldown_seconds
        delivery_status = "SUPPRESSED_COOLDOWN" if suppressed else "SIMULATED_DISPATCH"

        if not suppressed:
            if recipient and recipient != "operator@example.local" and SMTP_HOST and SMTP_USER and SMTP_PASSWORD:
                try:
                    email = EmailMessage()
                    email["From"] = SMTP_FROM or SMTP_USER
                    email["To"] = recipient
                    email["Subject"] = subject
                    email.set_content(message)
                    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as smtp:
                        smtp.ehlo()
                        smtp.starttls()
                        smtp.login(SMTP_USER, SMTP_PASSWORD)
                        smtp.send_message(email)
                    delivery_status = "DELIVERED"
                except Exception as exc:
                    delivery_status = f"PROVIDER_FAILED: {type(exc).__name__}"

        if last is not None and (now - last).total_seconds() < cooldown_seconds:
            return [
                {
                    "id": f"ntf-{uuid.uuid4().hex[:10]}",
                    "timestamp": now.isoformat(),
                    "trigger_type": trigger_type,
                    "severity": severity,
                    "channel": "EMAIL",
                    "recipient": recipient,
                    "subject": subject,
                    "message": message,
                    "delivery_status": delivery_status,
                    "event_id": event_id,
                    "retry_count": 0,
                }
            ]

        self._last_sent_by_key[dedupe_key] = now
        return [
            {
                "id": f"ntf-{uuid.uuid4().hex[:10]}",
                "timestamp": now.isoformat(),
                "trigger_type": trigger_type,
                "severity": severity,
                "channel": "EMAIL",
                "recipient": recipient,
                "subject": subject,
                "message": message,
                "delivery_status": delivery_status,
                "event_id": event_id,
                "retry_count": 0,
            }
        ]
