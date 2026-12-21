import React, { useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useXiotStore } from '../stores/useXiotStore';
import {
  PageHeader,
  VerificationLabel,
  formatClassLabel,
  formatDateTime,
} from '../components/StatusText';

export function HistoricalIntelligencePage() {
  const { snapshot } = useXiotStore();
  const [filterClass, setFilterClass] = useState<string>('ALL');
  if (!snapshot) return null;

  const hist = snapshot.decision?.historical_evaluation ?? null;
  const filteredEvents = snapshot.events.filter(
    (e) => filterClass === 'ALL' || e.event_type === filterClass
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Historical Intelligence"
        subtitle="Similarity matching across prior incidents, 5-gate historical response reuse verification, and reusable response policy registry."
      />

      <div className="p-4 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/50 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        <strong className="text-slate-900 dark:text-white">In plain English:</strong> Think of this page as XIoT&apos;s memory bank. Before repeating an old fix, it checks that at least {hist?.threshold_required ?? 7} similar past events were safely resolved with healthy sensors — if not, it refuses to take a shortcut.
      </div>

      {/* Current Reuse Gate Evaluation */}
      {hist && (
        <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Current Event Reuse Evaluation (Threshold: {hist.threshold_required} Similar Events)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{hist.reason}</p>
            </div>
            <div className="text-right font-mono tabular-nums text-xs shrink-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                {hist.similar_events_found} / {hist.threshold_required} matches
              </div>
              <div className={hist.can_reuse ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                {hist.can_reuse ? `REUSE: ${hist.reusable_response}` : 'REUSE REJECTED'}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
            {hist.gate_checks.map((g) => (
              <div
                key={g.gate}
                className={`p-3 rounded-md border text-xs ${
                  g.passed
                    ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/60'
                    : 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/60'
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                  {g.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-700 dark:text-rose-400 shrink-0" />
                  )}
                  <span className="truncate">{g.gate}</span>
                </div>
                <p className="mt-1.5 text-slate-600 dark:text-slate-400 leading-snug">{g.detail}</p>
              </div>
            ))}
          </div>

          {hist.matches.length > 0 && (
            <div className="pt-2">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Top Similar Historical Matches
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="text-left font-medium px-3 py-2">Event ID</th>
                      <th className="text-left font-medium px-3 py-2">Type</th>
                      <th className="text-right font-medium px-3 py-2">Similarity</th>
                      <th className="text-left font-medium px-3 py-2">Response Used</th>
                      <th className="text-left font-medium px-3 py-2">Verification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {hist.matches.map((m) => (
                      <tr key={m.event_id}>
                        <td className="px-3 py-2 font-mono">{m.event_id}</td>
                        <td className="px-3 py-2">{formatClassLabel(m.event_type)}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold">
                          {(m.similarity_score * 100).toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 font-mono">{m.response_used}</td>
                        <td className="px-3 py-2">
                          <VerificationLabel outcome={m.verification_outcome} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Incident History Log */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recorded Environmental Events ({filteredEvents.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Includes seeded simulated demonstration events marked below for Scenario D testing.
            </p>
          </div>
          <select
            aria-label="Filter events by classification"
            value={filterClass}
            onChange={(e) => setFilterClass(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
          >
            <option value="ALL">All Classifications</option>
            <option value="TEMPERATURE_HAZARD">Temperature Hazard</option>
            <option value="GAS_HAZARD">Gas Hazard</option>
            <option value="POOR_AIR_QUALITY">Poor Air Quality</option>
            <option value="LOW_LIGHT">Low Light</option>
            <option value="FIRE_SUSPECTED">Fire Suspected</option>
            <option value="CRITICAL_ENVIRONMENT">Critical Environment</option>
            <option value="SENSOR_ANOMALY">Sensor Anomaly</option>
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Timestamp</th>
                <th className="text-left font-medium px-3 py-2.5">Event Class</th>
                <th className="text-left font-medium px-3 py-2.5">Source</th>
                <th className="text-right font-medium px-3 py-2.5">Health Avg</th>
                <th className="text-left font-medium px-3 py-2.5">Response</th>
                <th className="text-left font-medium px-5 py-2.5">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredEvents.map((e) => (
                <tr key={e.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="px-5 py-2.5 font-mono tabular-nums whitespace-nowrap text-slate-600 dark:text-slate-400">
                    {formatDateTime(e.timestamp)}
                  </td>
                  <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                    {formatClassLabel(e.event_type)}
                    {e.is_seed_demo && (
                      <span className="ml-2 text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                        (seed demo)
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-600 dark:text-slate-400">{e.source}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{e.sensor_health_avg}</td>
                  <td className="px-3 py-2.5 font-mono">{e.executed_response}</td>
                  <td className="px-5 py-2.5">
                    <VerificationLabel outcome={e.verification_outcome} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Response Policies Registry */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Configured Response Policies
          </h2>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {snapshot.policies.map((pol) => (
            <div key={pol.id} className="p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">
                  {pol.name} ·{' '}
                  <span className="text-xs font-mono font-normal text-slate-500 dark:text-slate-400">
                    {pol.event_class}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{pol.description}</p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Constraints: {pol.safety_constraints.join(' | ')}
                </div>
              </div>
              <div className="text-xs font-mono tabular-nums text-left lg:text-right shrink-0 space-y-0.5 text-slate-600 dark:text-slate-400">
                <div className="font-semibold text-slate-900 dark:text-white">{pol.action_mode}</div>
                <div>Target: {pol.target_actuator ?? 'NONE'}</div>
                <div>
                  History: {pol.success_count} ok / {pol.failure_count} fail
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
