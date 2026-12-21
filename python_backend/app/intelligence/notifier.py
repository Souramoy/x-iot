"""Event-driven notification dispatcher with cooldown and duplicate suppression."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Dict, List


class NotificationEngine:
    def __init__(self) -> None:
        self._last_sent_by_key: Dict[str, datetime] = {}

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
                    "delivery_status": "SUPPRESSED_COOLDOWN",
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
                "delivery_status": "SIMULATED_DISPATCH",
                "event_id": event_id,
                "retry_count": 0,
            }
        ]
