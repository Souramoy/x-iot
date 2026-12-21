import React from 'react';
import { SENSOR_METADATA } from '../../shared/types';
import { useXiotStore } from '../stores/useXiotStore';
import { HealthStatusLabel, PageHeader } from '../components/StatusText';

export function SensorHealthPage() {
  const { snapshot, setActivePage } = useXiotStore();
  if (!snapshot) return null;

  const records = snapshot.sensor_health;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sensor Health Centre"
        subtitle="Independent rule-based and statistical sensor reliability checks. Physical sensor fault diagnosis does not rely solely on SHAP."
        actions={
          <button
            onClick={() => setActivePage('simulation')}
            className="px-3.5 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Inject Test Faults
          </button>
        }
      />

      <div className="p-4 rounded-lg bg-slate-100 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300">
        <strong>Reliability Score Notice:</strong> Scores (0–100) are transparent heuristic indicators combining freshness, operating bounds, rate-of-change, repeated-value stuck detection, noise variance, and cross-sensor checks — they are <strong>not</strong> scientifically calibrated probabilities.
      </div>

      {records.length === 0 ? (
        <div className="p-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          No sensor health telemetry available yet in the active operating mode.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {records.map((rec) => {
            const meta = SENSOR_METADATA[rec.sensor_key];
            return (
              <article
                key={rec.sensor_key}
                className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                      {meta.label}
                    </h2>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {meta.esp32Sensor} · {meta.esp32Pin} · Validity: {rec.validity_status}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <HealthStatusLabel status={rec.health_status} />
                    <div className="mt-1 font-mono tabular-nums text-sm font-semibold text-slate-900 dark:text-white">
                      {rec.reliability_score} / 100
                    </div>
                  </div>
                </div>

                {/* Score Bar */}
                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      rec.reliability_score >= 82
                        ? 'bg-emerald-600'
                        : rec.reliability_score >= 58
                          ? 'bg-amber-500'
                          : 'bg-rose-600'
                    }`}
                    style={{ width: `${rec.reliability_score}%` }}
                  />
                </div>

                {/* Reported vs Truth */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  <span>
                    Reported:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {rec.reported_value === null ? 'MISSING' : String(rec.reported_value)}
                    </strong>
                  </span>
                  {rec.ground_truth_value !== undefined && (
                    <span>
                      Ground Truth:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {String(rec.ground_truth_value)}
                      </strong>
                    </span>
                  )}
                  {rec.detected_fault && (
                    <span className="text-rose-700 dark:text-rose-400 font-semibold">
                      Fault: {rec.detected_fault}
                    </span>
                  )}
                </div>

                {/* Rule Matrix */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                  {(Object.entries(rec.checks) as Array<[string, 'PASS' | 'WARN' | 'FAIL']>).map(([k, status]) => (
                    <div key={k} className="text-left">
                      <div className="text-slate-500 dark:text-slate-400 truncate capitalize">
                        {k.replace(/_/g, ' ')}
                      </div>
                      <div
                        className={`font-mono font-semibold ${
                          status === 'PASS'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : status === 'WARN'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {status}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Evidence */}
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {rec.evidence.map((ev, i) => (
                    <li key={i}>• {ev}</li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
