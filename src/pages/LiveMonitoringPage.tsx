import React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, formatTime } from '../components/StatusText';
import { SENSOR_METADATA, SensorKey } from '../../shared/types';

export function LiveMonitoringPage() {
  const { snapshot, theme, stepSimulationTick } = useXiotStore();
  if (!snapshot) return null;

  const history = snapshot.telemetry_history;
  const latest = snapshot.latest_telemetry;
  const isDark = theme === 'dark';

  const chartData = history.map((r) => ({
    time: formatTime(r.timestamp),
    temperature: r.temperature,
    groundTruthTemp: r.ground_truth?.temperature ?? null,
    humidity: r.humidity,
    gas_level: r.gas_level,
    air_quality: r.air_quality,
    motion: r.motion === null ? null : r.motion ? 1 : 0,
    light_level: r.light_level === null ? null : r.light_level ? 1 : 0,
    sound_level: r.sound_level === null ? null : r.sound_level ? 1 : 0,
  }));

  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Monitoring"
        subtitle="Real-time environmental telemetry trends, data freshness, source metadata, and uncalibrated raw ESP32 ADC traces."
        actions={
          snapshot.mode === 'simulation' ? (
            <button
              onClick={stepSimulationTick}
              className="px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              Sample Next Reading
            </button>
          ) : null
        }
      />

      {/* Freshness Metadata Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Data Source</div>
          <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-white">
            {latest ? latest.source.toUpperCase() : snapshot.mode.toUpperCase()}
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Device Identifier</div>
          <div className="mt-1 font-mono font-semibold text-slate-900 dark:text-white">
            {latest ? latest.device_id : snapshot.hardware.device_id}
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Last Reading Timestamp</div>
          <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
            {latest ? formatTime(latest.timestamp) : 'None received'}
          </div>
        </div>
        <div className="p-3.5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
          <div className="text-slate-500 dark:text-slate-400">Samples in Window</div>
          <div className="mt-1 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
            {history.length} packets
          </div>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="p-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">
            No {snapshot.mode === 'hardware' ? 'hardware' : 'simulation'} telemetry recorded yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            {snapshot.mode === 'hardware'
              ? 'Hardware Mode never generates fake readings. Send ESP32 JSON packets to POST /api/hardware/telemetry or configure HARDWARE_API_URL.'
              : 'Start the simulation or click Sample Next Reading to populate live telemetry charts.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Chart 1: Temperature & Humidity */}
          <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Temperature (°C) &amp; Relative Humidity (% RH)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Dashed line shows simulated ground-truth temperature when present to highlight sensor fault divergence.
              </p>
            </div>
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: tickFill }} />
                  <YAxis tick={{ fontSize: 11, fill: tickFill }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="temperature" name="Reported Temp (°C)" stroke="#dc2626" strokeWidth={2} dot={false} connectNulls={false} />
                  {snapshot.mode === 'simulation' && (
                    <Line type="monotone" dataKey="groundTruthTemp" name="Ground Truth Temp (°C)" stroke="#0f172a" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
                  )}
                  <Line type="monotone" dataKey="humidity" name="Humidity (% RH)" stroke="#2563eb" strokeWidth={2} dot={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 2: Raw MQ-2 & MQ-135 ADC */}
          <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                MQ-2 &amp; MQ-135 Raw 12-Bit ADC Readings
              </h2>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
                Important: Raw uncalibrated ESP32 ADC counts (0–4095) — not calibrated gas ppm or CO2 concentration.
              </p>
            </div>
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: tickFill }} />
                  <YAxis domain={[0, 4095]} tick={{ fontSize: 11, fill: tickFill }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="gas_level" name="MQ-2 Raw ADC" stroke="#d97706" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="monotone" dataKey="air_quality" name="MQ-135 Raw ADC" stroke="#4f46e5" strokeWidth={2} dot={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Chart 3: Digital Sensors */}
          <section className="xl:col-span-2 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Digital Sensor States (PIR Motion, LDR Light, LM393 Sound)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                1 = Active / Bright (LDR) · 0 = Clear / Dark (LDR)
              </p>
            </div>
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="time" tick={{ fontSize: 11, fill: tickFill }} />
                  <YAxis domain={[0, 1]} ticks={[0, 1]} tick={{ fontSize: 11, fill: tickFill }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="stepAfter" dataKey="motion" name="PIR Motion" stroke="#059669" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="stepAfter" dataKey="light_level" name="LDR Bright" stroke="#eab308" strokeWidth={2} dot={false} connectNulls={false} />
                  <Line type="stepAfter" dataKey="sound_level" name="LM393 Sound" stroke="#7c3aed" strokeWidth={2} dot={false} connectNulls={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}

      {/* Channel Validity Reference Table */}
      <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Normalized Channel Specification (ESP32 Pinout Mapping)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
              <tr>
                <th className="text-left font-medium px-5 py-2.5">Sensor</th>
                <th className="text-left font-medium px-3 py-2.5">ESP32 Pin</th>
                <th className="text-right font-medium px-3 py-2.5">Latest Value</th>
                <th className="text-left font-medium px-3 py-2.5">Calibration Note</th>
                <th className="text-right font-medium px-5 py-2.5">Validity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-[13px]">
              {(Object.keys(SENSOR_METADATA) as SensorKey[]).map((key) => {
                const m = SENSOR_METADATA[key];
                const v = latest ? latest[key] : null;
                const status = latest ? latest.sensor_status[key] : 'MISSING';
                return (
                  <tr key={key}>
                    <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">{m.label}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {m.esp32Sensor} · {m.esp32Pin}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {v === null ? 'NULL (missing)' : typeof v === 'boolean' ? String(v) : `${v} ${m.unit}`}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">{m.calibrationNote}</td>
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
    </div>
  );
}
