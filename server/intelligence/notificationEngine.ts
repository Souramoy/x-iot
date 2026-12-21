import crypto from 'crypto';
import type { NotificationRecord, SystemConfiguration } from '../../shared/types';

export class NotificationEngine {
  private lastSentByKey = new Map<string, number>();

  public maybeEmit(params: {
    trigger_type: NotificationRecord['trigger_type'];
    severity: NotificationRecord['severity'];
    subject: string;
    message: string;
    event_id: string | null;
    dedupeKey: string;
    config: SystemConfiguration;
    nowMs?: number;
  }): NotificationRecord[] {
    const {
      trigger_type,
      severity,
      subject,
      message,
      event_id,
      dedupeKey,
      config,
      nowMs = Date.now(),
    } = params;

    const cooldownMs = Math.max(5, config.notification_cooldown_seconds) * 1000;
    const prev = this.lastSentByKey.get(dedupeKey);
    const suppressed = prev !== undefined && nowMs - prev < cooldownMs;

    const records: NotificationRecord[] = [];
    const channels: Array<{ channel: NotificationRecord['channel']; recipient: string; enabled: boolean }> = [
      {
        channel: 'EMAIL',
        recipient: config.notifications_email_recipient || 'ops-alerts@xiot.local',
        enabled: config.notifications_email_enabled,
      },
      {
        channel: 'SMS',
        recipient: config.notifications_sms_recipient || 'not-configured',
        enabled: config.notifications_sms_enabled,
      },
    ];

    for (const ch of channels) {
      if (!ch.enabled) continue;
      records.push({
        id: `ntf-${crypto.randomBytes(4).toString('hex')}`,
        timestamp: new Date(nowMs).toISOString(),
        trigger_type,
        severity,
        channel: ch.channel,
        recipient: ch.recipient,
        subject,
        message: suppressed
          ? `[Suppressed within ${config.notification_cooldown_seconds}s cooldown] ${message}`
          : message,
        delivery_status: suppressed ? 'SUPPRESSED_COOLDOWN' : 'SIMULATED_DISPATCH',
        event_id,
        retry_count: 0,
      });
    }

    if (!suppressed && records.length > 0) {
      this.lastSentByKey.set(dedupeKey, nowMs);
    }

    return records;
  }

  public clearCooldowns(): void {
    this.lastSentByKey.clear();
  }
}
