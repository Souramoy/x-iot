import React from 'react';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, VerificationLabel, formatDateTime } from '../components/StatusText';

export function ResponseVerificationPage() {
  const { snapshot, sendActuatorCommand } = useXiotStore();
  if (!snapshot) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Response Verification"
        subtitle="Actuator state management, command acknowledgements, before-and-after environmental comparison, and root-cause failure diagnosis."
      />

      <div className="p-4 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        <strong className="text-slate-900 dark:text-white">In plain English:</strong> Turning on a fan does not prove the room cooled down. This page compares room readings before and after an action so you know whether the fix actually worked, only partly worked, or failed.
      </div>

      {/* Actuator Command Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {snapshot.actuators.map((act) => (
          <div
            key={act.id}
            className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{act.name}</h2>
                <span
                  className={`text-[11px] font-mono font-semibold ${
                    act.is_active
                      ? 'text-blue-700 dark:text-blue-400'
                      : act.operational_status !== 'OPERATIONAL'
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {act.is_active ? 'ACTIVE' : 'IDLE'}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {act.description}
              </p>
              <div className="mt-2 text-[11px] font-mono text-slate-600 dark:text-slate-400 space-y-0.5">
                <div>Status: {act.installed ? act.operational_status : 'NOT_INSTALLED'}</div>
                <div>Mode: {snapshot.mode === 'simulation' ? 'Simulated actuator' : 'Hardware hold (unlinked)'}</div>
                <div>Last Ack: {act.last_acknowledged === null ? '—' : act.last_acknowledged ? 'YES' : 'NO'}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => sendActuatorCommand(act.id, 'ACTIVATE')}
                className="flex-1 px-2.5 py-1.5 rounded text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
              >
                Activate
              </button>
              <button
                onClick={() => sendActuatorCommand(act.id, 'DEACTIVATE')}
                className="flex-1 px-2.5 py-1.5 rounded text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Deactivate
              </button>
            </div>
          </div>
        ))}
      </section>

      {/* Verification Timeline */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Verification Outcomes &amp; Failure Diagnosis ({snapshot.verifications.length})
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Distinguishes verified recovery from partial, failed, or inconclusive checks when sensors or acknowledgements are unreliable.
          </p>
        </div>

        {snapshot.verifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            No actuator verifications recorded yet. Activate an actuator or trigger a hazard preset in Simulation Lab to watch gradual environmental response checks.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {snapshot.verifications.map((ver) => (
              <article key={ver.id} className="p-5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                      {ver.actuator_id}
                    </span>
                    <VerificationLabel outcome={ver.outcome} />
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {ver.is_simulated ? 'SIMULATED' : 'HARDWARE'} · {ver.elapsed_seconds}s elapsed
                    </span>
                  </div>
                  <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {formatDateTime(ver.started_at)}
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300">{ver.evidence_summary}</p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] font-mono bg-slate-50 dark:bg-slate-900/50 p-3 rounded border border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Expected:</span>{' '}
                    <span className="font-sans text-slate-700 dark:text-slate-300">{ver.expected_effect}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Observed Deltas:</span>{' '}
                    <span className="text-slate-900 dark:text-white">
                      {Object.keys(ver.observed_deltas).length
                        ? Object.entries(ver.observed_deltas)
                            .map(([k, v]) => `${k}: ${v}`)
                            .join(', ')
                        : 'Sampling in progress…'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Sensor Health:</span>{' '}
                    <span className={ver.sensor_health_during_check === 'HEALTHY' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}>
                      {ver.sensor_health_during_check}
                    </span>
                  </div>
                </div>

                {ver.failure_diagnosis.length > 0 && (
                  <div className="text-xs text-rose-800 dark:text-rose-300 space-y-0.5">
                    <div className="font-semibold">Failure / Inconclusive Diagnosis:</div>
                    {ver.failure_diagnosis.map((d, i) => (
                      <div key={i}>• {d}</div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Command Log */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Issued Actuator Commands ({snapshot.recent_commands.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Timestamp</th>
                <th className="text-left font-medium px-3 py-2.5">Actuator</th>
                <th className="text-left font-medium px-3 py-2.5">Action</th>
                <th className="text-left font-medium px-3 py-2.5">Origin</th>
                <th className="text-left font-medium px-3 py-2.5">Status</th>
                <th className="text-left font-medium px-5 py-2.5">Acknowledgement Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {snapshot.recent_commands.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-500 dark:text-slate-400">
                    No commands issued yet.
                  </td>
                </tr>
              ) : (
                snapshot.recent_commands.map((c) => (
                  <tr key={c.id}>
                    <td className="px-5 py-2.5 font-mono tabular-nums whitespace-nowrap">{formatDateTime(c.requested_at)}</td>
                    <td className="px-3 py-2.5 font-mono">{c.actuator_id}</td>
                    <td className="px-3 py-2.5 font-mono">{c.action}</td>
                    <td className="px-3 py-2.5 font-mono">{c.is_simulated ? 'SIMULATED' : 'HARDWARE'}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold">{c.status}</td>
                    <td className="px-5 py-2.5 text-slate-600 dark:text-slate-400">{c.acknowledgement_note}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
