import React, { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { SystemConfiguration } from '../../shared/types';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, formatDateTime } from '../components/StatusText';

export function SystemConfigPage() {
  const { snapshot, updateConfig, sendTestNotification } = useXiotStore();
  const [draft, setDraft] = useState<SystemConfiguration | null>(null);

  useEffect(() => {
    if (snapshot?.config && !draft) {
      setDraft({ ...snapshot.config });
    }
  }, [snapshot, draft]);

  if (!snapshot || !draft) return null;

  const save = () => {
    updateConfig(draft);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Configuration"
        subtitle="Tune simulation cadence, historical reuse thresholds, safety policy guardrails, hardware ESP32 polling settings, and notification cooldowns. No secret credentials are exposed here."
        actions={
          <button
            onClick={save}
            className="px-4 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            Save Configuration
          </button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Editable Settings */}
        <section className="xl:col-span-7 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white pb-2 border-b border-slate-200 dark:border-slate-800">
            Intelligence, Simulation &amp; Safety Policies
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Simulation Interval (ms)</span>
              <input
                type="number"
                min={1000}
                step={250}
                value={draft.simulation_interval_ms}
                onChange={(e) => setDraft({ ...draft, simulation_interval_ms: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Historical Reuse Threshold (count)</span>
              <input
                type="number"
                min={1}
                max={50}
                value={draft.historical_similarity_threshold}
                onChange={(e) => setDraft({ ...draft, historical_similarity_threshold: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Min Similarity Score (0.30–0.99)</span>
              <input
                type="number"
                step={0.02}
                min={0.3}
                max={0.99}
                value={draft.historical_min_similarity_score}
                onChange={(e) => setDraft({ ...draft, historical_min_similarity_score: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Stale Telemetry Threshold (sec)</span>
              <input
                type="number"
                min={5}
                max={300}
                value={draft.stale_data_threshold_seconds}
                onChange={(e) => setDraft({ ...draft, stale_data_threshold_seconds: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Hardware Device ID</span>
              <input
                type="text"
                value={draft.hardware_device_id}
                onChange={(e) => setDraft({ ...draft, hardware_device_id: e.target.value })}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Hardware Poll Interval (ms)</span>
              <input
                type="number"
                min={1500}
                step={250}
                value={draft.hardware_poll_interval_ms}
                onChange={(e) => setDraft({ ...draft, hardware_poll_interval_ms: Number(e.target.value) })}
                className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </label>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.auto_execute_safe_policies}
                onChange={(e) => setDraft({ ...draft, auto_execute_safe_policies: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span className="text-slate-800 dark:text-slate-200">
                Auto-execute safe simulated actuator policies (never active in Hardware Mode)
              </span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.require_approval_for_gas_hazard}
                onChange={(e) => setDraft({ ...draft, require_approval_for_gas_hazard: e.target.checked })}
                className="rounded border-slate-300"
              />
              <span className="text-slate-800 dark:text-slate-200">
                Require human approval before any ventilation actuation on raw MQ-2 gas hazards
              </span>
            </label>
          </div>

          {/* Notification Settings */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Notification Rules &amp; Cooldown
              </h3>
              <button
                onClick={() => sendTestNotification()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Bell className="w-3.5 h-3.5" />
                Send Test Alert
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Notification Cooldown (seconds)</span>
                <input
                  type="number"
                  min={5}
                  max={3600}
                  value={draft.notification_cooldown_seconds}
                  onChange={(e) => setDraft({ ...draft, notification_cooldown_seconds: Number(e.target.value) })}
                  className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Email Recipient</span>
                <input
                  type="email"
                  value={draft.notifications_email_recipient}
                  onChange={(e) => setDraft({ ...draft, notifications_email_recipient: e.target.value })}
                  className="w-full px-3 py-2 font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-5 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.notifications_email_enabled}
                  onChange={(e) => setDraft({ ...draft, notifications_email_enabled: e.target.checked })}
                />
                <span>Email Alerts ({snapshot.integrations.smtp_configured ? 'SMTP configured' : 'Simulated dispatch'})</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.notifications_sms_enabled}
                  onChange={(e) => setDraft({ ...draft, notifications_sms_enabled: e.target.checked })}
                />
                <span>SMS Alerts ({snapshot.integrations.sms_configured ? 'Twilio configured' : 'Simulated dispatch'})</span>
              </label>
            </div>
          </div>
        </section>

        {/* Right Column: Hardware Contract & Integration Status */}
        <div className="xl:col-span-5 space-y-6">
          <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              ESP32 Hardware Integration Contract
            </h2>
            <p className="text-slate-600 dark:text-slate-400">
              Hardware Mode consumes normalized telemetry via the server-side adapter. Credentials remain strictly in environment variables.
            </p>
            <div className="space-y-1.5 font-mono text-[11px] bg-slate-50 dark:bg-slate-900/60 p-3 rounded border border-slate-200 dark:border-slate-800">
              <div>POST /api/hardware/telemetry (x-api-key: INGEST_KEY)</div>
              <div>GET /api/telemetry/latest?source=hardware&amp;device_id=esp32_01</div>
              <div>GET /api/telemetry/history?source=hardware&amp;limit=50</div>
            </div>
            <div className="pt-2 space-y-1.5">
              <div className="font-semibold text-slate-800 dark:text-slate-200">Planned ESP32 Pinout</div>
              <div className="grid grid-cols-2 gap-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                <span>DHT11 (Temp/Hum): GPIO 4</span>
                <span>PIR Motion: GPIO 5</span>
                <span>LDR Module: GPIO 34</span>
                <span>MQ-2 Gas (raw): GPIO 32</span>
                <span>MQ-135 AQ (raw): GPIO 35</span>
                <span>LM393 Sound: GPIO 13</span>
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200">Server-Side Integration Readiness</div>
              <div className="flex justify-between">
                <span>Incident Report LLM (Gemini)</span>
                <span className="font-mono">{snapshot.integrations.gemini_configured ? 'CONFIGURED' : 'FALLBACK MODE'}</span>
              </div>
              <div className="flex justify-between">
                <span>External Hardware API URL</span>
                <span className="font-mono">{snapshot.integrations.hardware_api_configured ? 'CONFIGURED' : 'AWAITING URL'}</span>
              </div>
              <div className="flex justify-between">
                <span>SMTP Email Provider</span>
                <span className="font-mono">{snapshot.integrations.smtp_configured ? 'CONFIGURED' : 'LOCAL SIM'}</span>
              </div>
              <div className="flex justify-between">
                <span>Twilio SMS Provider</span>
                <span className="font-mono">{snapshot.integrations.sms_configured ? 'CONFIGURED' : 'LOCAL SIM'}</span>
              </div>
              <div className="flex justify-between">
                <span>Voice Escalation</span>
                <span className="font-mono text-slate-400">PLANNED</span>
              </div>
            </div>
          </section>

          <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Notification Dispatch History ({snapshot.notifications.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[300px] overflow-y-auto text-xs">
              {snapshot.notifications.length === 0 ? (
                <div className="p-5 text-center text-slate-500 dark:text-slate-400">
                  No alerts dispatched yet. Alerts are cooldown-gated and never fire every 2 seconds.
                </div>
              ) : (
                snapshot.notifications.map((n) => (
                  <div key={n.id} className="p-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white truncate">{n.subject}</span>
                      <span className="font-mono text-[10px] text-slate-500 shrink-0">{n.delivery_status}</span>
                    </div>
                    <div className="text-slate-600 dark:text-slate-400">{n.message}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {n.channel} · {n.recipient} · {formatDateTime(n.timestamp)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
