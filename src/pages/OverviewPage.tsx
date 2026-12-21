import React from 'react';
import {
  ArrowDown,
  ArrowRight,
  Brain,
  CheckSquare,
  FileText,
  GitBranch,
  History,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { SENSOR_METADATA, SensorKey } from '../../shared/types';
import { useXiotStore } from '../stores/useXiotStore';
import {
  PageHeader,
  VerificationLabel,
  formatClassLabel,
  formatTime,
  getClassTone,
} from '../components/StatusText';

export function OverviewPage() {
  const { snapshot, setActivePage, applyPreset, generateReport, generatingReport } = useXiotStore();
  if (!snapshot) return null;

  const t = snapshot.latest_telemetry;
  const pred = snapshot.prediction;
  const expl = snapshot.explanation;
  const dec = snapshot.decision;
  const latestVer = snapshot.verifications[0] ?? null;
  const unhealthyCount = snapshot.sensor_health.filter((s) => s.health_status !== 'HEALTHY').length;
  const avgReliability =
    snapshot.sensor_health.length > 0
      ? Math.round(snapshot.sensor_health.reduce((s, h) => s + h.reliability_score, 0) / snapshot.sensor_health.length)
      : null;
  const activeIncidents = snapshot.events.filter(
    (e) => e.final_status === 'ACTIVE' || e.final_status === 'AWAITING_APPROVAL' || e.final_status === 'UNRESOLVED'
  );

  // Build crystal-clear everyday summary for non-technical viewers
  let plainHeadline = 'Waiting for sensor readings…';
  let plainDetail = 'Switch back to Simulation Mode or connect an ESP32 board to begin live analysis.';
  if (pred && t) {
    const topDriver = expl?.contributions[0]?.label.replace(' (MQ-2)', '').replace(' (MQ-135)', '') ?? 'sensor clues';
    if (pred.predicted_class === 'NORMAL') {
      plainHeadline = 'Everything looks normal and safe right now.';
      plainDetail =
        unhealthyCount === 0
          ? 'All 7 sensors are giving trustworthy readings and the room is within comfortable limits. No action is needed.'
          : `Room values look calm, though ${unhealthyCount} sensor channel(s) need an inspection.`;
    } else if (pred.predicted_class === 'SENSOR_ANOMALY' || unhealthyCount > 0) {
      plainHeadline = 'Hold on — one or more sensors may not be trustworthy.';
      plainDetail = `Before taking automatic action, XIoT flagged ${unhealthyCount || 1} sensor channel(s) with suspicious readings. Check Sensor Health Centre to compare truth vs. reported values.`;
    } else if (pred.predicted_class === 'GAS_HAZARD' || pred.predicted_class === 'FIRE_SUSPECTED' || pred.predicted_class === 'CRITICAL_ENVIRONMENT') {
      plainHeadline = `Safety alert: ${formatClassLabel(pred.predicted_class)} detected — waiting for a human.`;
      plainDetail = `Driven mostly by ${topDriver}. For safety, XIoT refuses to auto-start ventilation fans during gas or fire alerts until an operator approves it.`;
    } else if (pred.predicted_class === 'TEMPERATURE_HAZARD') {
      plainHeadline = `The room is too hot (${t.temperature ?? '—'} °C).`;
      plainDetail = dec?.decision_mode === 'REUSE_HISTORICAL_POLICY'
        ? `Main clue: ${topDriver}. XIoT matched ${dec.historical_evaluation.similar_events_found} similar past events and reused the proven cooling fan plan.`
        : `Main clue: ${topDriver}. Recommended action: ${dec?.selected_action_label ?? 'check cooling options'}.`;
    } else if (pred.predicted_class === 'POOR_AIR_QUALITY') {
      plainHeadline = 'Indoor air quality readings look elevated.';
      plainDetail = `Main clue: ${topDriver} (raw uncalibrated reading). Recommended action: ${dec?.selected_action_label ?? 'increase ventilation'}.`;
    } else if (pred.predicted_class === 'LOW_LIGHT') {
      plainHeadline = 'The room looks dark right now.';
      plainDetail = `The light sensor reported dark. Recommended action: ${dec?.selected_action_label ?? 'turn on lighting'}.`;
    } else {
      plainHeadline = `${formatClassLabel(pred.predicted_class)} detected.`;
      plainDetail = `Main clue: ${topDriver}. Current plan: ${dec?.selected_action_label ?? 'continue monitoring'}.`;
    }
  }

  const stageClass =
    'w-full text-left p-4 rounded-lg border transition-colors hover:border-blue-400 dark:hover:border-blue-500';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview Dashboard"
        subtitle="A plain-English look at what your sensors see, what the AI thinks is happening, why it thinks that, and whether its chosen fix worked."
        actions={
          <>
            <button
              onClick={() => setActivePage('simulation')}
              className="px-3.5 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              Open Simulation Lab
            </button>
            <button
              onClick={() => generateReport()}
              disabled={generatingReport || !t}
              className="px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {generatingReport ? 'Generating…' : 'Generate Incident Report'}
            </button>
          </>
        }
      />

      {/* Layman-Friendly Live Story + One-Click Guided Demos */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Right now, in plain English
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white tracking-tight">
            {plainHeadline}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            {plainDetail}
          </p>
        </div>

        {snapshot.mode === 'simulation' && (
          <div className="flex flex-col gap-1.5 shrink-0">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Try a one-click demo:
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => applyPreset('temperature_hazard')}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Overheating Room
              </button>
              <button
                onClick={() => applyPreset('sensor_fault_demo')}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Broken Sensor
              </button>
              <button
                onClick={() => applyPreset('gas_hazard')}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Gas Safety Hold
              </button>
              {pred && pred.predicted_class !== 'NORMAL' && (
                <button
                  onClick={() => applyPreset('normal_baseline')}
                  className="px-3 py-1.5 rounded-md text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Reset to Normal
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Primary KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="System summary metrics">
        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Room Status (AI Guess)</div>
          <div className={`mt-1.5 text-lg font-semibold tracking-tight ${pred ? getClassTone(pred.predicted_class) : 'text-slate-500'}`}>
            {pred ? formatClassLabel(pred.predicted_class) : 'No Telemetry'}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {pred ? `${(pred.confidence * 100).toFixed(1)}% confident · RF v1.0` : 'Waiting for data'}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Can We Trust the Sensors?</div>
          <div className="mt-1.5 text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {avgReliability !== null ? `${avgReliability} / 100` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {snapshot.sensor_health.length === 0
              ? 'No active sensor stream'
              : unhealthyCount === 0
                ? 'All 7 sensors look healthy'
                : `${unhealthyCount} sensor(s) look suspicious`}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Where Data Comes From</div>
          <div className="mt-1.5 text-lg font-semibold text-slate-900 dark:text-white">
            {snapshot.mode === 'simulation'
              ? snapshot.simulation.running
                ? 'Virtual Room (Live)'
                : 'Virtual Room (Paused)'
              : snapshot.hardware.connection_state.replace('_', ' ')}
          </div>
          <div className="mt-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {t ? `Updated ${formatTime(t.timestamp)} · ${t.device_id}` : `Device ${snapshot.hardware.device_id}`}
          </div>
        </div>

        <div className="p-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-xs text-slate-500 dark:text-slate-400">Did Our Last Action Work?</div>
          <div className="mt-1.5">
            {latestVer ? (
              <VerificationLabel outcome={latestVer.outcome} />
            ) : (
              <span className="text-lg font-semibold text-slate-700 dark:text-slate-300">No Action Needed</span>
            )}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 truncate">
            {activeIncidents.length > 0
              ? `${activeIncidents.length} open event(s) being tracked`
              : 'No unresolved issues'}
          </div>
        </div>
      </section>

      {/* Main Split: 6-Stage Interactive Pipeline (echoing attached diagram) + Latest Readings */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Explainable Intelligence Pipeline
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live state across all 6 stages. Select any stage to inspect its module.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {snapshot.events.length} logged events
            </span>
          </div>

          <div className="mt-4 space-y-2">
            {/* Stage 1 */}
            <button
              onClick={() => setActivePage(snapshot.mode === 'simulation' ? 'simulation' : 'monitoring')}
              className={`${stageClass} bg-blue-50/70 dark:bg-blue-950/25 border-blue-200 dark:border-blue-900/60`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <SlidersHorizontal className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    1. Collect Room Readings (Simulated or Real ESP32)
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {snapshot.mode === 'simulation'
                  ? `Virtual room sensors are running (scenario: ${snapshot.simulation.active_preset.replace(/_/g, ' ')}, update #${snapshot.simulation.tick_count}).`
                  : `Listening for real ESP32 hardware packets (${snapshot.hardware.connection_state}, ${snapshot.hardware.ingested_count} received).`}
              </p>
            </button>

            <div className="flex justify-center text-slate-400" aria-hidden="true">
              <ArrowDown className="w-4 h-4" />
            </div>

            {/* Stage 2 */}
            <button
              onClick={() => setActivePage('explainability')}
              className={`${stageClass} bg-blue-50/70 dark:bg-blue-950/25 border-blue-200 dark:border-blue-900/60`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Brain className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    2. Spot the Room Condition (Random Forest AI)
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                {pred
                  ? `Current guess: ${formatClassLabel(pred.predicted_class)} (${(pred.confidence * 100).toFixed(1)}% confident, synthetic validation model)`
                  : 'Waiting for a valid sensor reading'}
              </p>
            </button>

            <div className="flex justify-center text-slate-400" aria-hidden="true">
              <ArrowDown className="w-4 h-4" />
            </div>

            {/* Stage 3 */}
            <button
              onClick={() => setActivePage('sensor-health')}
              className={`${stageClass} bg-blue-50/70 dark:bg-blue-950/25 border-blue-200 dark:border-blue-900/60`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    3. Explain Why &amp; Check If Sensors Are Lying (SHAP + Health)
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {expl
                  ? `${expl.explanation_text}`
                  : 'Checks which sensor drove the guess and separately flags stuck, noisy, or broken sensors.'}
              </p>
            </button>

            <div className="flex justify-center text-slate-400" aria-hidden="true">
              <ArrowDown className="w-4 h-4" />
            </div>

            {/* Stage 4 */}
            <button
              onClick={() => setActivePage('history')}
              className={`${stageClass} bg-indigo-50/60 dark:bg-indigo-950/25 border-indigo-200 dark:border-indigo-900/60`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <History className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    4. Check Past Memory (Historical Intelligence)
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {dec
                  ? `Found ${dec.historical_evaluation.similar_events_found} similar past events (needs ${dec.historical_evaluation.threshold_required}) · ${dec.historical_evaluation.can_reuse ? 'Reusing a proven past fix' : 'Evaluating fresh safety rules'}.`
                  : 'Looks for past events like this one to see if an old fix already worked safely.'}
              </p>
            </button>

            {/* Stage 4 Branch Indicator */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
              <div
                className={`p-3 rounded-lg border text-xs ${
                  dec?.decision_mode === 'REUSE_HISTORICAL_POLICY'
                    ? 'bg-indigo-50 dark:bg-indigo-950/35 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-indigo-200'
                    : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="font-semibold">Familiar Situation</div>
                <div className="mt-0.5">Reuse a proven fix once all 5 safety checks pass.</div>
              </div>
              <div
                className={`p-3 rounded-lg border text-xs ${
                  dec && dec.decision_mode !== 'REUSE_HISTORICAL_POLICY' && dec.predicted_class !== 'NORMAL'
                    ? 'bg-indigo-50 dark:bg-indigo-950/35 border-indigo-400 dark:border-indigo-500 text-indigo-950 dark:text-indigo-200'
                    : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="font-semibold">New or Risky Situation</div>
                <div className="mt-0.5">Use safety rules and pause for human approval on gas/fire.</div>
              </div>
            </div>

            <div className="flex justify-center text-slate-400" aria-hidden="true">
              <ArrowDown className="w-4 h-4" />
            </div>

            {/* Stage 5 */}
            <button
              onClick={() => setActivePage('verification')}
              className={`${stageClass} bg-indigo-50/60 dark:bg-indigo-950/25 border-indigo-200 dark:border-indigo-900/60`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <GitBranch className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    5. Decide Safely &amp; Verify the Fix Actually Worked
                  </span>
                </div>
                <CheckSquare className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {dec
                  ? `Plan: ${dec.selected_action_label} · Uses clear safety rules (not a black box).`
                  : 'Checks whether the fan, alarm, or light ran and whether the room improved afterward.'}
              </p>
            </button>

            <div className="flex justify-center text-slate-400" aria-hidden="true">
              <ArrowDown className="w-4 h-4" />
            </div>

            {/* Stage 6 */}
            <button
              onClick={() => setActivePage('reports')}
              className={`${stageClass} bg-emerald-50/70 dark:bg-emerald-950/25 border-emerald-200 dark:border-emerald-900/60`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    6. Write a Human-Readable Report &amp; Send Alerts
                  </span>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                {snapshot.reports.length} saved report(s) · {snapshot.notifications.length} alert(s) logged ·{' '}
                {snapshot.integrations.gemini_configured ? 'AI report writer ready' : 'Structured fallback writer active'}
              </p>
            </button>
          </div>
        </section>

        {/* Right Column: Latest Environmental Readings & Actuators */}
        <div className="xl:col-span-5 space-y-6">
          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Latest Sensor Readings
              </h2>
              <button
                onClick={() => setActivePage('monitoring')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                View Charts
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Channel</th>
                    <th className="text-right font-medium px-3 py-2.5">Reported</th>
                    <th className="text-right font-medium px-5 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(Object.keys(SENSOR_METADATA) as SensorKey[]).map((key) => {
                    const meta = SENSOR_METADATA[key];
                    const val = t ? t[key] : null;
                    const status = t ? t.sensor_status[key] : 'MISSING';
                    const formatted =
                      val === null
                        ? 'MISSING'
                        : meta.isBoolean
                          ? key === 'light_level'
                            ? val
                              ? 'Bright'
                              : 'Dark'
                            : val
                              ? 'Detected'
                              : 'Clear'
                          : `${val}`;

                    return (
                      <tr key={key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-5 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100 text-[13px]">
                            {meta.label}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {meta.esp32Sensor} · {meta.esp32Pin}
                            {meta.isRawAdc ? ' · uncalibrated' : ''}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[13px] text-slate-900 dark:text-slate-100">
                          {formatted}{' '}
                          {val !== null && !meta.isBoolean && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {meta.unit}
                            </span>
                          )}
                        </td>
                        <td
                          className={`px-5 py-2.5 text-right text-xs font-medium ${
                            status === 'VALID'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {status}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Actuator States
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {snapshot.mode === 'simulation' ? 'Simulated actuators' : 'No physical relay linked'}
              </span>
            </div>
            <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
              {snapshot.actuators.map((act) => (
                <div key={act.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {act.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {act.installed ? act.operational_status : 'Not Installed'} · Delay {act.response_delay_sec}s
                    </div>
                  </div>
                  <div
                    className={`text-xs font-mono font-medium whitespace-nowrap ${
                      act.is_active
                        ? 'text-blue-700 dark:text-blue-400'
                        : act.operational_status !== 'OPERATIONAL'
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {act.is_active ? 'ACTIVE (SIM)' : 'IDLE'}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
