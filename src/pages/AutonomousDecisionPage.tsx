import React from 'react';
import { CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import { useXiotStore } from '../stores/useXiotStore';
import { PageHeader, formatClassLabel, getClassTone } from '../components/StatusText';

export function AutonomousDecisionPage() {
  const { snapshot, evaluateDecisionNow, approveDecision, sendActuatorCommand } = useXiotStore();
  if (!snapshot) return null;

  const dec = snapshot.decision;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Autonomous Decisions"
        subtitle="Second explainability layer: deterministic policy selection, safety checks, alternatives considered, and human-approval gating."
        actions={
          <button
            onClick={evaluateDecisionNow}
            className="px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            Re-Evaluate Decision
          </button>
        }
      />

      <div className="p-4 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/20 border border-indigo-200 dark:border-indigo-900/50 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        <strong className="text-slate-900 dark:text-white">In plain English:</strong> Safety rules always beat shortcuts. Routine issues (like a warm room) can suggest a proven fan plan, while dangerous gas or fire alerts pause right here until a human clicks Approve.
      </div>

      {!dec ? (
        <div className="p-10 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500 dark:text-slate-400">
          No telemetry available to evaluate an autonomous decision.
        </div>
      ) : (
        <>
          {/* Selected Decision Card */}
          <section className="p-6 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <div className="text-xs font-mono text-indigo-700 dark:text-indigo-400">
                  {dec.decision_mode} · Structured Decision Trace (Rule-Based Policy)
                </div>
                <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
                  {dec.selected_action_label}
                </h2>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Triggered by{' '}
                  <span className={`font-semibold ${getClassTone(dec.predicted_class)}`}>
                    {formatClassLabel(dec.predicted_class)}
                  </span>{' '}
                  ({(dec.prediction_confidence * 100).toFixed(1)}% confidence) · Target Actuator:{' '}
                  <span className="font-mono">{dec.selected_actuator ?? 'NONE'}</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {dec.requires_human_approval && dec.approval_status === 'PENDING' ? (
                  <>
                    <button
                      onClick={() => approveDecision(true)}
                      className="px-3.5 py-2 rounded-md text-xs font-medium bg-emerald-700 text-white hover:bg-emerald-600 whitespace-nowrap"
                    >
                      Approve &amp; Execute
                    </button>
                    <button
                      onClick={() => approveDecision(false)}
                      className="px-3.5 py-2 rounded-md text-xs font-medium border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap"
                    >
                      Reject Action
                    </button>
                  </>
                ) : dec.selected_actuator && !dec.executed ? (
                  <button
                    onClick={() => sendActuatorCommand(dec.selected_actuator!, 'ACTIVATE')}
                    className="px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap"
                  >
                    Dispatch {snapshot.mode === 'simulation' ? 'Simulated ' : ''}Command
                  </button>
                ) : (
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                    Approval: {dec.approval_status} {dec.executed ? '· Dispatched' : ''}
                  </span>
                )}
              </div>
            </div>

            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {dec.decision_explanation}
            </p>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              Note: Because policy selection uses deterministic safety constraints rather than a black-box ML model, explainability is delivered via a structured decision trace rather than forcing SHAP onto rules.
            </div>
          </section>

          {/* Safety Checks & Sensor Trust */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <section className="xl:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Deterministic Safety Checks
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {dec.safety_checks.map((s) => (
                  <div key={s.rule} className="py-3 flex items-start gap-2.5 text-xs">
                    {s.status === 'PASS' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    ) : s.status === 'CAUTION' ? (
                      <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {s.rule} · <span className="font-mono font-normal">{s.status}</span>
                      </div>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-400 leading-relaxed">
                        {s.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Alternatives Rejected */}
            <section className="xl:col-span-6 p-5 rounded-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 space-y-3">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Alternatives Considered &amp; Rejection Trace
              </h3>
              {dec.alternatives_considered.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No alternative actions competed for this event.</p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {dec.alternatives_considered.map((alt, i) => (
                    <div key={i} className="py-3 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{alt.action_label}</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400">{alt.actuator_id}</span>
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">Note: {alt.score_note}</div>
                      <div className="text-slate-700 dark:text-slate-300">Rejected: {alt.rejected_reason}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
