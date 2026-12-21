import React, { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { IncidentReport } from '../../shared/types';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, formatDateTime } from '../components/StatusText';

const SECTION_LABELS: Array<{ key: keyof IncidentReport['sections']; label: string }> = [
  { key: 'incident_id', label: '1. Incident ID' },
  { key: 'date_and_time', label: '2. Date and Time' },
  { key: 'event_classification', label: '3. Event Classification' },
  { key: 'environmental_readings', label: '4. Environmental Readings' },
  { key: 'sensor_health', label: '5. Sensor Health' },
  { key: 'ml_prediction', label: '6. ML Prediction' },
  { key: 'shap_explanation', label: '7. SHAP Explanation' },
  { key: 'historical_event_comparison', label: '8. Historical Event Comparison' },
  { key: 'selected_response', label: '9. Selected Response' },
  { key: 'decision_explanation', label: '10. Decision Explanation' },
  { key: 'actuator_command', label: '11. Actuator Command' },
  { key: 'response_verification', label: '12. Response Verification' },
  { key: 'failure_diagnosis', label: '13. Failure Diagnosis' },
  { key: 'final_system_status', label: '14. Final System Status' },
  { key: 'recommended_next_steps', label: '15. Recommended Next Steps' },
];

export function IncidentReportsPage() {
  const { snapshot, generateReport, generatingReport } = useXiotStore();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!snapshot) return null;
  const reports = snapshot.reports;
  const activeReport =
    reports.find((r) => r.id === selectedId) ?? reports[0] ?? null;

  const downloadJson = (report: IncidentReport) => {
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.incident_id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadMarkdown = (report: IncidentReport) => {
    const lines = [
      `# XIoT Incident Report: ${report.incident_id}`,
      ``,
      `Generator: ${report.generator} (${report.generator_note})`,
      ``,
      `## Executive Summary`,
      report.narrative_summary,
      ``,
      `## Structured Evidence Sections`,
      ...SECTION_LABELS.map((s) => `### ${s.label}\n${report.sections[s.key]}\n`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.incident_id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incident Reports"
        subtitle="Audit-ready 15-section environmental incident reports grounded strictly in verified telemetry, SHAP values, and decision traces."
        actions={
          <button
            onClick={async () => {
              const r = await generateReport();
              if (r) setSelectedId(r.id);
            }}
            disabled={generatingReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            {generatingReport ? 'Generating Report…' : 'Generate New Report'}
          </button>
        }
      />

      {reports.length === 0 ? (
        <div className="p-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-900 dark:text-white">No incident reports generated yet</div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Click Generate New Report to compile the latest environmental event using{' '}
            {snapshot.integrations.gemini_configured ? 'Gemini' : 'the deterministic structured fallback writer'}.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* History List */}
          <aside className="xl:col-span-4 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Stored Reports ({reports.length})
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
              {reports.map((r) => {
                const selected = activeReport?.id === r.id;
                return (
                  <button
                    key={r.id}
                    onClick={() => setSelectedId(r.id)}
                    className={`w-full text-left p-4 transition-colors ${
                      selected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                        {r.incident_id}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {r.generator === 'gemini-helium' ? 'LLM' : 'Fallback'}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                      {r.event_classification}
                    </div>
                    <div className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {formatDateTime(r.created_at)}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Active Report Detail */}
          {activeReport && (
            <article className="xl:col-span-8 p-6 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-semibold font-mono text-slate-900 dark:text-white">
                    {activeReport.incident_id}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {activeReport.generator_note}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => downloadMarkdown(activeReport)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export MD
                  </button>
                  <button
                    onClick={() => downloadJson(activeReport)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export JSON
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-md bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Narrative Summary
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {activeReport.narrative_summary}
                </p>
              </div>

              <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {SECTION_LABELS.map((sec) => (
                  <div key={sec.key} className="py-2.5 grid grid-cols-1 md:grid-cols-12 gap-2">
                    <dt className="md:col-span-4 font-semibold text-slate-700 dark:text-slate-300">
                      {sec.label}
                    </dt>
                    <dd className="md:col-span-8 text-slate-800 dark:text-slate-200 leading-relaxed">
                      {activeReport.sections[sec.key]}
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
