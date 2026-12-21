import React from 'react';
import { Pause, Play, RotateCcw, StepForward } from 'lucide-react';
import {
  ActuatorFaultMode,
  SENSOR_METADATA,
  SensorFaultMode,
  SensorKey,
} from '../../shared/types';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, formatClassLabel, getClassTone } from '../components/StatusText';

const SENSOR_FAULT_OPTIONS: Array<{ value: SensorFaultMode; label: string }> = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'DISCONNECTED', label: 'Disconnected' },
  { value: 'STUCK', label: 'Stuck at Current Value' },
  { value: 'BIASED_HIGH', label: 'Biased High' },
  { value: 'BIASED_LOW', label: 'Biased Low' },
  { value: 'NOISY', label: 'Noisy Channel' },
  { value: 'RANDOM_SPIKES', label: 'Random Spikes' },
  { value: 'INTERMITTENT', label: 'Intermittent Missing' },
];

const ACTUATOR_FAULT_OPTIONS: Array<{ value: ActuatorFaultMode; label: string }> = [
  { value: 'OPERATIONAL', label: 'Installed & Operational' },
  { value: 'NOT_INSTALLED', label: 'Not Installed' },
  { value: 'FAULTY', label: 'Faulty Hardware' },
  { value: 'UNRESPONSIVE', label: 'Unresponsive' },
  { value: 'COMMAND_NOT_ACKNOWLEDGED', label: 'Command Not Acknowledged' },
];

export function SimulationLabPage() {
  const {
    snapshot,
    presets,
    startSimulation,
    pauseSimulation,
    stepSimulationTick,
    resetSimulation,
    resetEnvironmentOnly,
    updateEnvironment,
    setSensorFault,
    setActuatorFault,
    applyPreset,
    setOperatingMode,
  } = useXiotStore();

  if (!snapshot) return null;
  const truth = snapshot.simulation.ground_truth;
  const reported = snapshot.latest_telemetry;
  const running = snapshot.simulation.running;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Simulation Lab"
        subtitle="Persistent manual environment controls, ground-truth versus sensor-reported comparison, sensor fault injection, and actuator failure simulation."
        actions={
          <>
            {snapshot.mode === 'hardware' && (
              <button
                onClick={() => setOperatingMode('simulation')}
                className="px-3 py-2 rounded-md text-xs font-medium bg-blue-700 text-white hover:bg-blue-600 whitespace-nowrap"
              >
                Switch to Simulation
              </button>
            )}
            <button
              onClick={() => (running ? pauseSimulation() : startSimulation())}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
            >
              {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {running ? 'Pause Simulation' : 'Resume Simulation'}
            </button>
            <button
              onClick={stepSimulationTick}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <StepForward className="w-3.5 h-3.5" />
              Step 1 Tick
            </button>
            <button
              onClick={resetEnvironmentOnly}
              className="px-3 py-2 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              Reset Values
            </button>
            <button
              onClick={resetSimulation}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All
            </button>
          </>
        }
      />

      <div className="p-4 rounded-lg bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-950 dark:text-blue-200 leading-relaxed">
        <strong>How to try this lab:</strong>{' '}
        <strong>1.</strong> Pick a scenario preset below (or drag the sliders).{' '}
        <strong>2.</strong> Optionally break a sensor or fan on the right to see how XIoT catches faults.{' '}
        <strong>3.</strong> Open <strong>Explainability Centre</strong>, <strong>Autonomous Decisions</strong>, or <strong>Response Verification</strong> in the sidebar to see how XIoT explained and handled it.
      </div>

      {/* Preset Environmental Scenarios */}
      <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Scenario Presets
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              One-click presets remain active until changed or reset. The simulator never injects random hazards.
            </p>
          </div>
          {snapshot.prediction && (
            <div className="text-right shrink-0">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Live Classification</div>
              <div className={`text-sm font-semibold ${getClassTone(snapshot.prediction.predicted_class)}`}>
                {formatClassLabel(snapshot.prediction.predicted_class)}
              </div>
            </div>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {presets.map((p) => {
            const active = snapshot.simulation.active_preset === p.id;
            return (
              <button
                key={p.id}
                onClick={() => applyPreset(p.id)}
                className={`p-3 rounded-md border text-left transition-colors ${
                  active
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{p.name}</div>
                <div className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {p.description}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: Persistent Manual Controls + Ground Truth vs Reported Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Persistent Environmental Controls (Ground Truth)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Adjust true physical conditions; faulty sensors may diverge from these values.
            </p>
          </div>

          {/* Numeric sliders */}
          {(
            [
              { key: 'temperature', step: 0.5, min: -10, max: 80 },
              { key: 'humidity', step: 1, min: 0, max: 100 },
              { key: 'gas_level', step: 25, min: 0, max: 4095 },
              { key: 'air_quality', step: 25, min: 0, max: 4095 },
            ] as const
          ).map(({ key, step, min, max }) => {
            const meta = SENSOR_METADATA[key];
            const val = truth[key];
            return (
              <div key={key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor={`slider-${key}`} className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {meta.label}
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      aria-label={`${meta.label} numeric value`}
                      min={min}
                      max={max}
                      step={step}
                      value={val}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        if (Number.isFinite(num)) updateEnvironment({ [key]: num });
                      }}
                      className="w-20 px-2 py-1 text-right text-xs font-mono tabular-nums rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                    />
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 w-14">
                      {meta.unit}
                    </span>
                  </div>
                </div>
                <input
                  id={`slider-${key}`}
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={val}
                  onChange={(e) => updateEnvironment({ [key]: Number(e.target.value) })}
                  className="w-full xiot-slider"
                />
                <div className="flex justify-between text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <span>{min}</span>
                  <span>
                    Normal: {meta.normalMin}–{meta.normalMax} {meta.unit}
                  </span>
                  <span>{max}</span>
                </div>
              </div>
            );
          })}

          {/* Digital Switches */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(
              [
                { key: 'motion', label: 'PIR Motion', onText: 'Detected', offText: 'Clear' },
                { key: 'light_level', label: 'LDR Light', onText: 'Bright', offText: 'Dark' },
                { key: 'sound_level', label: 'LM393 Sound', onText: 'Detected', offText: 'Quiet' },
              ] as const
            ).map((item) => {
              const active = truth[item.key];
              return (
                <button
                  key={item.key}
                  onClick={() => updateEnvironment({ [item.key]: !active })}
                  className={`p-3 rounded-md border text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/35 text-blue-900 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <div className="text-xs font-medium">{item.label}</div>
                  <div className="mt-1 font-mono text-sm font-semibold">
                    {active ? item.onText : item.offText}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right Column: Fault Injection + Ground Truth vs Reported */}
        <div className="xl:col-span-6 space-y-6">
          <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Ground Truth vs. Sensor-Reported &amp; Fault Injection
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inject sensor faults to observe divergence between physical truth and reported readings.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-medium px-4 py-2.5">Sensor</th>
                    <th className="text-right font-medium px-2 py-2.5">Truth</th>
                    <th className="text-right font-medium px-2 py-2.5">Reported</th>
                    <th className="text-left font-medium px-4 py-2.5">Fault Mode</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {(Object.keys(SENSOR_METADATA) as SensorKey[]).map((key) => {
                    const meta = SENSOR_METADATA[key];
                    const tVal = truth[key];
                    const rVal = reported && reported.source === 'simulation' ? reported[key] : null;
                    const fault = snapshot.simulation.faults[key];
                    const diverged =
                      rVal === null ||
                      (typeof tVal === 'number' && typeof rVal === 'number'
                        ? Math.abs(rVal - tVal) >= (key === 'temperature' ? 4 : key === 'humidity' ? 8 : 350)
                        : tVal !== rVal);

                    return (
                      <tr key={key}>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {meta.label}
                        </td>
                        <td className="px-2 py-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {typeof tVal === 'boolean' ? (tVal ? 'true' : 'false') : tVal}
                        </td>
                        <td
                          className={`px-2 py-2.5 text-right font-mono tabular-nums font-medium ${
                            diverged
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {rVal === null ? 'NULL' : typeof rVal === 'boolean' ? (rVal ? 'true' : 'false') : rVal}
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            aria-label={`Fault mode for ${meta.label}`}
                            value={fault}
                            onChange={(e) => setSensorFault(key, e.target.value as SensorFaultMode)}
                            className="w-full min-w-[150px] px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
                          >
                            {SENSOR_FAULT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Actuator Fault Injection
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Simulate missing, faulty, unresponsive, or unacknowledged actuators to test failure diagnosis.
              </p>
            </div>
            <div className="p-4 space-y-3">
              {snapshot.actuators.map((act) => (
                <div key={act.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b last:border-b-0 last:pb-0 border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{act.name}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      State: {act.is_active ? 'ACTIVE (SIM)' : 'IDLE'} · Delay: {act.response_delay_sec}s
                    </div>
                  </div>
                  <select
                    aria-label={`Actuator fault mode for ${act.name}`}
                    value={act.fault_mode}
                    onChange={(e) => setActuatorFault(act.id, e.target.value as ActuatorFaultMode)}
                    className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white min-w-[200px]"
                  >
                    {ACTUATOR_FAULT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
