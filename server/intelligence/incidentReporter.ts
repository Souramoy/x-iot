import crypto from 'crypto';
import type {
  ActuatorCommand,
  AutonomousDecision,
  EnvironmentalEvent,
  IncidentReport,
  MlPrediction,
  ResponseVerification,
  SensorHealthRecord,
  ShapExplanation,
  TelemetryReading,
} from '../../shared/types';
import { getGeminiClient } from '../lib/gemini';

export interface ReportContextInput {
  event: EnvironmentalEvent;
  telemetry: TelemetryReading;
  healthRecords: SensorHealthRecord[];
  prediction: MlPrediction | null;
  explanation: ShapExplanation | null;
  decision: AutonomousDecision | null;
  command: ActuatorCommand | null;
  verification: ResponseVerification | null;
}

function formatReadings(t: TelemetryReading): string {
  const parts = [
    `Temperature: ${t.temperature !== null ? `${t.temperature} °C` : 'MISSING'} [${t.sensor_status.temperature}]`,
    `Humidity: ${t.humidity !== null ? `${t.humidity} % RH` : 'MISSING'} [${t.sensor_status.humidity}]`,
    `MQ-2 Gas (raw ADC, uncalibrated): ${t.gas_level !== null ? t.gas_level : 'MISSING'} [${t.sensor_status.gas_level}]`,
    `MQ-135 Air Quality (raw ADC, uncalibrated): ${t.air_quality !== null ? t.air_quality : 'MISSING'} [${t.sensor_status.air_quality}]`,
    `PIR Motion: ${t.motion !== null ? (t.motion ? 'Detected' : 'Clear') : 'MISSING'} [${t.sensor_status.motion}]`,
    `LDR Light: ${t.light_level !== null ? (t.light_level ? 'Bright' : 'Dark') : 'MISSING'} [${t.sensor_status.light_level}]`,
    `LM393 Sound: ${t.sound_level !== null ? (t.sound_level ? 'Detected' : 'Quiet') : 'MISSING'} [${t.sensor_status.sound_level}]`,
  ];
  return `${parts.join(' | ')} (Source: ${t.source}, Device: ${t.device_id})`;
}

export function buildDeterministicSections(ctx: ReportContextInput, incidentId: string): IncidentReport['sections'] {
  const { event, telemetry, healthRecords, prediction, explanation, decision, command, verification } = ctx;
  const unhealthy = healthRecords.filter((h) => h.health_status !== 'HEALTHY');
  const healthLine =
    unhealthy.length === 0
      ? `All ${healthRecords.length} channels HEALTHY (heuristic average ${event.sensor_health_avg}/100 — not calibrated probability).`
      : `${unhealthy.length} channel(s) flagged: ${unhealthy.map((u) => `${u.sensor_key}=${u.health_status} (${u.detected_fault ?? 'warning'}, ${u.reliability_score}/100)`).join('; ')}.`;

  const predLine = prediction
    ? `${prediction.predicted_class} at ${(prediction.confidence * 100).toFixed(1)}% confidence using ${prediction.model_version} (metrics from synthetic validation dataset).`
    : `${event.event_type} (no separate prediction packet linked).`;

  const shapLine = explanation
    ? `${explanation.explanation_text} Note: ${explanation.causality_disclaimer}`
    : `Top contributing feature recorded: ${event.shap_top_feature}.`;

  const histLine = decision
    ? `Found ${decision.historical_evaluation.similar_events_found} similar events (threshold ${decision.historical_evaluation.threshold_required}, mean similarity ${(decision.historical_evaluation.avg_similarity * 100).toFixed(1)}%). ${decision.historical_evaluation.reason}`
    : 'Historical comparison not attached to this event.';

  const cmdLine = command
    ? `${command.action} ${command.actuator_id} (${command.is_simulated ? 'SIMULATED ACTUATOR' : 'HARDWARE MODE'}) — status ${command.status}. ${command.acknowledgement_note}`
    : 'No actuator command dispatched.';

  const verLine = verification
    ? `Outcome: ${verification.outcome} after ${verification.elapsed_seconds}s. ${verification.evidence_summary}`
    : `Outcome: ${event.verification_outcome}.`;

  const diagLine =
    verification && verification.failure_diagnosis.length > 0
      ? verification.failure_diagnosis.join(' ')
      : 'No failure diagnosis triggered.';

  const nextSteps =
    verification?.outcome === 'RESPONSE_FAILED'
      ? 'Inspect actuator hardware availability, verify sensor calibration, and confirm environment visually before clearing.'
      : decision?.requires_human_approval
        ? 'Operator review required: inspect site safely, evaluate gas/fire risk, and approve or reject mitigation.'
        : unhealthy.length > 0
          ? 'Inspect flagged sensor wiring and power rail before re-enabling autonomous control.'
          : 'Continue standard monitoring and retain event outcome in Historical Intelligence for future similarity checks.';

  return {
    incident_id: incidentId,
    date_and_time: telemetry.timestamp,
    event_classification: `${event.event_type} (${event.source} source)`,
    environmental_readings: formatReadings(telemetry),
    sensor_health: healthLine,
    ml_prediction: predLine,
    shap_explanation: shapLine,
    historical_event_comparison: histLine,
    selected_response: decision?.selected_action_label ?? event.recommended_response,
    decision_explanation: decision?.decision_explanation ?? 'Policy decision trace unavailable.',
    actuator_command: cmdLine,
    response_verification: verLine,
    failure_diagnosis: diagLine,
    final_system_status: event.final_status,
    recommended_next_steps: nextSteps,
  };
}

export async function generateIncidentReport(ctx: ReportContextInput): Promise<IncidentReport> {
  const incidentId = `INC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const sections = buildDeterministicSections(ctx, incidentId);
  const structuredEvidence: Record<string, unknown> = {
    incident_id: incidentId,
    event_id: ctx.event.id,
    telemetry_source: ctx.telemetry.source,
    device_id: ctx.telemetry.device_id,
    timestamp: ctx.telemetry.timestamp,
    readings: {
      temperature_c: ctx.telemetry.temperature,
      humidity_pct: ctx.telemetry.humidity,
      mq2_raw_adc: ctx.telemetry.gas_level,
      mq135_raw_adc: ctx.telemetry.air_quality,
      pir_motion: ctx.telemetry.motion,
      ldr_bright: ctx.telemetry.light_level,
      lm393_sound: ctx.telemetry.sound_level,
    },
    sensor_health: ctx.healthRecords.map((h) => ({
      sensor: h.sensor_key,
      status: h.health_status,
      reliability_heuristic: h.reliability_score,
      fault: h.detected_fault,
    })),
    prediction: ctx.prediction
      ? {
          class: ctx.prediction.predicted_class,
          confidence: ctx.prediction.confidence,
          model_version: ctx.prediction.model_version,
        }
      : null,
    shap_top: ctx.explanation?.contributions.slice(0, 4).map((c) => ({
      feature: c.feature,
      contribution: c.contribution,
    })),
    decision: ctx.decision
      ? {
          mode: ctx.decision.decision_mode,
          selected: ctx.decision.selected_action_label,
          requires_human_approval: ctx.decision.requires_human_approval,
          historical_matches: ctx.decision.historical_evaluation.similar_events_found,
        }
      : null,
    command: ctx.command
      ? {
          actuator: ctx.command.actuator_id,
          status: ctx.command.status,
          is_simulated: ctx.command.is_simulated,
        }
      : null,
    verification: ctx.verification
      ? {
          outcome: ctx.verification.outcome,
          deltas: ctx.verification.observed_deltas,
          diagnosis: ctx.verification.failure_diagnosis,
        }
      : null,
  };

  let narrativeSummary = `Incident ${incidentId} classified as ${sections.event_classification}. ${sections.ml_prediction} ${sections.shap_explanation} Action: ${sections.selected_response}. Verification: ${sections.response_verification}`;
  let generator: IncidentReport['generator'] = 'deterministic_fallback';
  let generatorNote = 'Generated with deterministic structured template (no LLM API key configured).';
  let status: IncidentReport['status'] = 'LLM_FALLBACK';

  const ai = getGeminiClient();
  if (ai) {
    try {
      const prompt = [
        'Write a concise, objective, operator-ready environmental incident summary (4 to 6 sentences) strictly using the provided structured XIoT evidence JSON.',
        'Critical rules:',
        '- Do NOT invent or alter any sensor values, predictions, SHAP numbers, historical event counts, actuator states, or verification outcomes.',
        '- Never label raw MQ-2 or MQ-135 ADC values as calibrated ppm or CO2.',
        '- Clearly state if the actuator was simulated rather than real physical hardware.',
        '- Clearly note that SHAP describes model feature influence, not physical causality.',
        '',
        'Evidence JSON:',
        JSON.stringify(structuredEvidence, null, 2),
      ].join('\n');

      const interactionPromise = ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are an industrial IoT incident reporting writer. Be factual, concise, and faithful strictly to provided structured telemetry evidence.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini request timed out after 8s')), 8000)
      );

      const interaction = await Promise.race([interactionPromise, timeoutPromise]);

      const text = interaction.output_text?.trim();
      if (text && text.length > 20) {
        narrativeSummary = text;
        generator = 'gemini-helium';
        generatorNote = 'Narrative generated via server-side Gemini Interactions API strictly grounded in structured evidence.';
        status = 'FINAL';
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unknown LLM error';
      generatorNote = `Gemini API unavailable (${msg.slice(0, 120)}); fell back to deterministic structured report.`;
      status = 'LLM_FALLBACK';
    }
  }

  return {
    id: `rep-${crypto.randomBytes(5).toString('hex')}`,
    incident_id: incidentId,
    event_id: ctx.event.id,
    created_at: new Date().toISOString(),
    generator,
    generator_note: generatorNote,
    status,
    event_classification: ctx.event.event_type,
    final_system_status: ctx.event.final_status,
    narrative_summary: narrativeSummary,
    sections,
    structured_evidence: structuredEvidence,
  };
}
