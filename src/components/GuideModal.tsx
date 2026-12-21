import React, { useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import { PageId, useXiotStore } from '../stores/useXiotStore';

const PAGE_GUIDE: Array<{ id: PageId; name: string; plain: string }> = [
  { id: 'overview', name: 'Overview Dashboard', plain: 'Big-picture status: Is the room safe right now, and what is the system doing?' },
  { id: 'monitoring', name: 'Live Monitoring', plain: 'Charts showing how temperature, humidity, gas, air, light, motion, and sound change over time.' },
  { id: 'simulation', name: 'Simulation Lab', plain: 'Playroom where you change the room climate, pick scenarios, or intentionally break a sensor or fan.' },
  { id: 'sensor-health', name: 'Sensor Health Centre', plain: 'Trust check for each sensor: Is a sensor working properly, stuck, noisy, biased, or disconnected?' },
  { id: 'explainability', name: 'Explainability Centre', plain: 'Shows WHY the AI chose its label using red/blue bars for each sensor clue.' },
  { id: 'history', name: 'Historical Intelligence', plain: 'Memory bank: Have we seen at least 7 very similar events before, and did our fix work?' },
  { id: 'decisions', name: 'Autonomous Decisions', plain: 'Shows what action XIoT recommends, what safety rules ran, and lets you approve/reject risky actions.' },
  { id: 'verification', name: 'Response Verification', plain: 'Before-and-after proof: Did turning on the fan or light actually improve the room?' },
  { id: 'reports', name: 'Incident Reports', plain: 'Creates a plain-English 15-section summary you can download as Markdown or JSON.' },
  { id: 'settings', name: 'System Configuration', plain: 'Adjust speed, memory threshold (default 7), safety locks, alerts, and ESP32 settings.' },
];

const GLOSSARY: Array<{ term: string; meaning: string }> = [
  {
    term: 'Ground Truth vs. Reported',
    meaning: 'Ground Truth is what the simulated room really feels like (e.g., 24°C). Reported is what the sensor claims (e.g., 42°C if broken). Showing both proves fault detection works.',
  },
  {
    term: 'Random Forest (AI Model)',
    meaning: 'A team of 35 simple flowcharts ("decision trees") that each vote on what is happening in the room. The majority vote wins.',
  },
  {
    term: 'SHAP (Red & Blue Bars)',
    meaning: 'Shows how much each sensor pushed the AI confidence up (red) or down (blue) from its starting guess. It explains the AI math — not physical wiring causes.',
  },
  {
    term: 'Raw ADC (MQ-2 & MQ-135)',
    meaning: 'A raw electrical number (0 to 4095) from the sensor pin. It is NOT yet calibrated to real-world gas ppm or CO2 levels.',
  },
  {
    term: '5-Gate Historical Reuse',
    meaning: 'XIoT only repeats an old fix automatically if all 5 checks pass: enough past cases (default 7), high similarity, past success, healthy sensors, and safe rules.',
  },
  {
    term: 'Heuristic Trust Score (0–100)',
    meaning: 'A rule-based check for stuck, missing, noisy, or jumping readings. It is a helpful indicator, not a scientific probability.',
  },
  {
    term: 'Simulation vs. Hardware Mode',
    meaning: 'Simulation runs a safe virtual room on your computer. Hardware waits for a real ESP32 board and never fakes readings when disconnected.',
  },
];

export function GuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setActivePage } = useXiotStore();
  const [tab, setTab] = useState<'start' | 'pages' | 'glossary'>('start');

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60"
      role="dialog"
      aria-modal="true"
      aria-labelledby="xiot-guide-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
            <h2 id="xiot-guide-title" className="text-base font-semibold text-slate-900 dark:text-white">
              How XIoT Works (Plain-English Guide)
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close guide"
            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-5 text-xs font-medium shrink-0">
          {(
            [
              { id: 'start', label: 'Start Here' },
              { id: 'pages', label: 'What Each Page Does' },
              { id: 'glossary', label: 'Simple Glossary' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`pb-2.5 border-b-2 transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'border-blue-700 dark:border-blue-400 text-blue-700 dark:text-blue-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          {tab === 'start' && (
            <>
              <p>
                Think of <strong>XIoT</strong> as a smart room safety monitor that <strong>explains its thinking</strong> instead of just sounding a beep.
              </p>
              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <strong>1. Sense the room:</strong> Reads 7 signals (heat, humidity, gas/smoke sensitivity, air quality, motion, light, sound) every 2 seconds.
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <strong>2. Spot problems &amp; check trust:</strong> An AI model labels the room condition while separate rules check whether any sensor is broken, stuck, or missing.
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <strong>3. Explain why:</strong> Shows which sensors pushed the AI toward its answer using easy red/blue bars.
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <strong>4. Check past memory &amp; act safely:</strong> If at least 7 similar past events were fixed safely, it reuses that fix. Dangerous alerts (gas/fire) always wait for human approval.
                </div>
                <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                  <strong>5. Verify &amp; report:</strong> Checks before-and-after readings to confirm the action actually helped, then writes a clear 15-section report.
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tip: Try the 3 quick demo buttons at the top of the Overview Dashboard to see overheating, broken sensors, and gas safety holds in action! A full guide is also saved in <span className="font-mono">README.md</span>.
              </p>
            </>
          )}

          {tab === 'pages' && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {PAGE_GUIDE.map((p) => (
                <div key={p.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white">{p.name}</div>
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{p.plain}</div>
                  </div>
                  <button
                    onClick={() => {
                      setActivePage(p.id);
                      onClose();
                    }}
                    className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 mt-0.5"
                  >
                    Open
                  </button>
                </div>
              ))}
            </div>
          )}

          {tab === 'glossary' && (
            <dl className="divide-y divide-slate-200 dark:divide-slate-800">
              {GLOSSARY.map((g) => (
                <div key={g.term} className="py-2.5">
                  <dt className="text-sm font-semibold text-slate-900 dark:text-white">{g.term}</dt>
                  <dd className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">{g.meaning}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </div>
  );
}
