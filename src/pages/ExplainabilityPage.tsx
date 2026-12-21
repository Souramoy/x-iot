import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, formatClassLabel, getClassTone } from '../components/StatusText';

export function ExplainabilityPage() {
  const { snapshot, modelMetrics, theme } = useXiotStore();
  if (!snapshot) return null;

  const pred = snapshot.prediction;
  const expl = snapshot.explanation;
  const isDark = theme === 'dark';
  const gridStroke = isDark ? '#1e293b' : '#e2e8f0';
  const tickFill = isDark ? '#94a3b8' : '#64748b';

  const shapChartData =
    expl?.contributions.map((c) => ({
      name: c.label.replace(' (MQ-2)', '').replace(' (MQ-135)', ''),
      contribution: c.contribution,
      direction: c.direction,
      health: c.sensor_health,
    })) ?? [];

  const probChartData =
    pred?.probabilities.slice(0, 6).map((p) => ({
      name: formatClassLabel(p.label),
      pct: Number((p.probability * 100).toFixed(1)),
      label: p.label,
    })) ?? [];

  const globalImpData =
    modelMetrics?.global_feature_importance.map((f) => ({
      name: f.label.replace(' (MQ-2)', '').replace(' (MQ-135)', ''),
      importance: Number((f.mean_abs_importance * 100).toFixed(1)),
    })) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Explainability Centre"
        subtitle="First explainability layer: Random Forest class probabilities, exact tree-path SHAP feature contributions, global importance, and synthetic validation metrics."
      />

      {!pred || !expl ? (
        <div className="p-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          Waiting for validated telemetry to generate predictions and SHAP contributions.
        </div>
      ) : (
        <>
          {/* Summary Statement */}
          <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Predicted Environmental Condition</div>
                <div className={`text-2xl font-semibold ${getClassTone(pred.predicted_class)}`}>
                  {formatClassLabel(pred.predicted_class)}
                </div>
              </div>
              <div className="text-left sm:text-right font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 space-y-0.5">
                <div className="text-lg font-semibold text-slate-900 dark:text-white">
                  {(pred.confidence * 100).toFixed(1)}%
                </div>
                <div>
                  Base E[f(x)]: {expl.base_value.toFixed(3)} · Reconstructed: {expl.reconstructed_probability.toFixed(3)}
                </div>
                <div>{pred.model_version} · Tree-Path SHAP</div>
              </div>
            </div>

            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {expl.explanation_text}
            </p>
            <div className="p-3 rounded-md bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              <strong>How to read this chart:</strong> The AI starts with a neutral guess of{' '}
              <span className="font-mono font-medium text-slate-900 dark:text-white">{(expl.base_value * 100).toFixed(1)}%</span>, then looks at each sensor clue.{' '}
              <span className="text-rose-700 dark:text-rose-400 font-medium">Red bars</span> pushed confidence <strong>up</strong> toward {formatClassLabel(pred.predicted_class)};{' '}
              <span className="text-blue-700 dark:text-blue-400 font-medium">blue bars</span> pushed it <strong>down</strong>. Add them together and you get the final{' '}
              <span className="font-mono font-medium text-slate-900 dark:text-white">{(expl.reconstructed_probability * 100).toFixed(1)}%</span> score.
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {expl.causality_disclaimer}
            </p>

            {expl.sensor_caveats.length > 0 && (
              <div className="p-3 rounded-md bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                <div className="font-semibold">Sensor Health Caveats Active During Inference</div>
                {expl.sensor_caveats.map((c, i) => (
                  <div key={i}>• {c}</div>
                ))}
              </div>
            )}
          </section>

          {/* Charts: SHAP Waterfall/Contributions + Class Probabilities */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-7 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                SHAP Signed Feature Contributions (Waterfall Delta)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
                Positive bars increase probability toward {pred.predicted_class}; negative bars push away from it.
              </p>
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={shapChartData} layout="vertical" margin={{ left: 24, right: 20, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: tickFill }} />
                    <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 11, fill: tickFill }} />
                    <ReferenceLine x={0} stroke={tickFill} />
                    <Tooltip
                      formatter={(val: unknown) => [Number(val).toFixed(4), 'SHAP Δ']}
                      contentStyle={{
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        borderColor: isDark ? '#334155' : '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="contribution" radius={[0, 3, 3, 0]}>
                      {shapChartData.map((entry, idx) => (
                        <Cell
                          key={idx}
                          fill={entry.contribution >= 0 ? '#dc2626' : '#2563eb'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="xl:col-span-5 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Class Probability Distribution
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 mb-4">
                Top 6 classes from the 35-tree Random Forest ensemble.
              </p>
              <div className="h-[290px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={probChartData} layout="vertical" margin={{ left: 28, right: 20, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: tickFill }} />
                    <YAxis dataKey="name" type="category" width={145} tick={{ fontSize: 11, fill: tickFill }} />
                    <Tooltip
                      formatter={(val: unknown) => [`${val}%`, 'Probability']}
                      contentStyle={{
                        backgroundColor: isDark ? '#0f172a' : '#ffffff',
                        borderColor: isDark ? '#334155' : '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="pct" fill="#4f46e5" radius={[0, 3, 3, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          {/* Contributions Table */}
          <section className="rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Per-Feature Contribution Breakdown
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Feature</th>
                    <th className="text-right font-medium px-3 py-2.5">Input Value</th>
                    <th className="text-right font-medium px-3 py-2.5">SHAP Delta</th>
                    <th className="text-left font-medium px-3 py-2.5">Influence</th>
                    <th className="text-right font-medium px-5 py-2.5">Sensor Health</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {expl.contributions.map((c) => (
                    <tr key={c.feature}>
                      <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-slate-100">{c.label}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {c.value === null ? 'MISSING' : String(c.value)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold ${
                          c.contribution > 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : c.contribution < 0
                              ? 'text-blue-700 dark:text-blue-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {c.contribution >= 0 ? '+' : ''}
                        {c.contribution.toFixed(4)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400 capitalize">{c.direction}</td>
                      <td
                        className={`px-5 py-2.5 text-right font-medium ${
                          c.sensor_health === 'HEALTHY'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {c.sensor_health}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {/* Synthetic Model Validation Section */}
      {modelMetrics && (
        <section className="p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Model Evaluation — {modelMetrics.dataset_label}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {modelMetrics.train_samples} train / {modelMetrics.test_samples} held-out test samples · {modelMetrics.n_estimators} trees · max depth {modelMetrics.max_depth}
              </p>
            </div>
            <div className="font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 flex gap-4">
              <span>Acc: <strong>{(modelMetrics.accuracy * 100).toFixed(1)}%</strong></span>
              <span>Macro F1: <strong>{(modelMetrics.macro_f1 * 100).toFixed(1)}%</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-5 h-[230px]">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Global Mean |SHAP| Feature Importance (%)
              </div>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={globalImpData} layout="vertical" margin={{ left: 20, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: tickFill }} />
                  <YAxis dataKey="name" type="category" width={115} tick={{ fontSize: 11, fill: tickFill }} />
                  <Tooltip
                    formatter={(v: unknown) => [`${v}%`, 'Share']}
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="importance" fill="#0f172a" className="dark:fill-blue-500" radius={[0, 3, 3, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="xl:col-span-7 overflow-x-auto">
              <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">
                Per-Class Synthetic Validation Metrics
              </div>
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="text-left font-medium px-3 py-2">Class</th>
                    <th className="text-right font-medium px-2 py-2">Support</th>
                    <th className="text-right font-medium px-2 py-2">Precision</th>
                    <th className="text-right font-medium px-2 py-2">Recall</th>
                    <th className="text-right font-medium px-3 py-2">F1 Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                  {modelMetrics.per_class.map((row) => (
                    <tr key={row.label}>
                      <td className="px-3 py-1.5 font-sans font-medium text-slate-800 dark:text-slate-200">
                        {formatClassLabel(row.label)}
                      </td>
                      <td className="px-2 py-1.5 text-right">{row.support}</td>
                      <td className="px-2 py-1.5 text-right">{(row.precision * 100).toFixed(1)}%</td>
                      <td className="px-2 py-1.5 text-right">{(row.recall * 100).toFixed(1)}%</td>
                      <td className="px-3 py-1.5 text-right">{(row.f1 * 100).toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
