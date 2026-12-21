import crypto from 'crypto';
import type {
  ActuatorKey,
  ActuatorState,
  AutonomousDecision,
  DecisionAlternative,
  DecisionMode,
  HistoricalReuseEvaluation,
  MlPrediction,
  ResponsePolicy,
  SafetyCheckItem,
  SensorHealthRecord,
} from '../../shared/types';

export function evaluateAutonomousDecision(params: {
  eventId: string;
  telemetryId: string;
  prediction: MlPrediction;
  healthRecords: SensorHealthRecord[];
  historical: HistoricalReuseEvaluation;
  actuators: ActuatorState[];
  policies: ResponsePolicy[];
  requireApprovalForGasHazard: boolean;
}): AutonomousDecision {
  const {
    eventId,
    telemetryId,
    prediction,
    healthRecords,
    historical,
    actuators,
    policies,
    requireApprovalForGasHazard,
  } = params;

  const avgReliability =
    healthRecords.length > 0
      ? Math.round(healthRecords.reduce((s, r) => s + r.reliability_score, 0) / healthRecords.length)
      : 0;
  const faultySensors = healthRecords
    .filter((r) => r.health_status === 'FAULTY' || r.health_status === 'DISCONNECTED' || r.health_status === 'STALE')
    .map((r) => r.sensor_key);
  const unreliableWarning = faultySensors.length > 0 || avgReliability < 75;

  const actuatorMap = new Map(actuators.map((a) => [a.id, a]));
  const policy = policies.find((p) => p.event_class === prediction.predicted_class) ?? null;

  const safetyChecks: SafetyCheckItem[] = [
    {
      rule: 'Sensor Trust Gate',
      status: unreliableWarning ? 'BLOCK' : 'PASS',
      detail: unreliableWarning
        ? `Unreliable sensor(s) detected: ${faultySensors.join(', ') || `avg reliability ${avgReliability}/100`}. Do not actuate blindly.`
        : `All sensor channels passed minimum reliability check (avg ${avgReliability}/100).`,
    },
    {
      rule: 'Deterministic Safety Override',
      status:
        prediction.predicted_class === 'FIRE_SUSPECTED' ||
        prediction.predicted_class === 'CRITICAL_ENVIRONMENT'
          ? 'BLOCK'
          : prediction.predicted_class === 'GAS_HAZARD' && requireApprovalForGasHazard
            ? 'CAUTION'
            : 'PASS',
      detail:
        prediction.predicted_class === 'FIRE_SUSPECTED'
          ? 'Automated ventilation prohibited for suspected fire (airflow can intensify combustion).'
          : prediction.predicted_class === 'GAS_HAZARD'
            ? 'Gas hazard (raw MQ-2 ADC spike): non-spark-rated fan must NOT auto-start without human clearance.'
            : prediction.predicted_class === 'CRITICAL_ENVIRONMENT'
              ? 'Compounded hazards require immediate operator supervision before mitigation.'
              : 'No deterministic safety block active for this environmental class.',
    },
    {
      rule: 'LLM Isolation Guarantee',
      status: 'PASS',
      detail: 'Action selection is strictly deterministic/policy-driven; LLM never controls actuators directly.',
    },
  ];

  const alternatives: DecisionAlternative[] = [];
  let decisionMode: DecisionMode = 'NO_ACTION_SAFETY_HOLD';
  let selectedActuator: ActuatorKey | null = null;
  let selectedActionLabel = 'No Automated Action';
  let requiresHumanApproval = false;
  let approvalStatus: AutonomousDecision['approval_status'] = 'NOT_REQUIRED';
  let explanation = '';

  const checkActuatorAvail = (id: ActuatorKey) => {
    const act = actuatorMap.get(id);
    if (!act) return { ok: false, note: `${id} is not configured.` };
    if (!act.installed) return { ok: false, note: `${act.name} is NOT INSTALLED.` };
    if (act.operational_status !== 'OPERATIONAL') {
      return { ok: false, note: `${act.name} status is ${act.operational_status}.` };
    }
    return { ok: true, note: `${act.name} is installed and operational.` };
  };

  if (prediction.predicted_class === 'NORMAL') {
    decisionMode = 'NO_ACTION_SAFETY_HOLD';
    selectedActuator = null;
    selectedActionLabel = 'Continue Monitoring (Nominal)';
    explanation = 'Environment is classified NORMAL with no active hazard requiring actuation.';
    alternatives.push({
      action_label: 'Activate Ventilation Fan',
      actuator_id: 'ventilation_fan',
      score_note: 'Unnecessary energy draw',
      rejected_reason: 'All telemetry remains within normal baseline limits.',
    });
  } else if (prediction.predicted_class === 'SENSOR_ANOMALY' || unreliableWarning && prediction.predicted_class !== 'FIRE_SUSPECTED' && prediction.predicted_class !== 'CRITICAL_ENVIRONMENT') {
    decisionMode = 'NO_ACTION_SAFETY_HOLD';
    selectedActuator = null;
    selectedActionLabel = 'Hold Actuation — Inspect Sensor Integrity';
    requiresHumanApproval = true;
    approvalStatus = 'PENDING';
    explanation = `Automated response suspended because sensor reliability is compromised (${faultySensors.join(', ') || `avg ${avgReliability}/100`}). Verify physical sensors before trusting environmental classification.`;
    alternatives.push({
      action_label: 'Auto-Mitigate via Ventilation Fan',
      actuator_id: 'ventilation_fan',
      score_note: 'Unsafe on untrusted telemetry',
      rejected_reason: 'Triggered readings may reflect sensor fault rather than actual environment.',
    });
    alternatives.push({
      action_label: 'Trigger Safety Alarm',
      actuator_id: 'alarm',
      score_note: 'Maintenance alert alternative',
      rejected_reason: 'Held pending human confirmation to avoid false hazard evacuation.',
    });
  } else if (
    prediction.predicted_class === 'FIRE_SUSPECTED' ||
    prediction.predicted_class === 'CRITICAL_ENVIRONMENT' ||
    (prediction.predicted_class === 'GAS_HAZARD' && requireApprovalForGasHazard)
  ) {
    decisionMode = 'REQUEST_HUMAN_APPROVAL';
    selectedActuator = 'alarm';
    selectedActionLabel = 'Activate Safety Alarm & Request Human Approval';
    requiresHumanApproval = true;
    approvalStatus = 'PENDING';
    const fanCheck = checkActuatorAvail('ventilation_fan');
    safetyChecks.push({
      rule: 'Alarm Availability Check',
      status: checkActuatorAvail('alarm').ok ? 'PASS' : 'CAUTION',
      detail: checkActuatorAvail('alarm').note,
    });
    explanation = `High-risk ${prediction.predicted_class} detected (${(prediction.confidence * 100).toFixed(1)}% confidence). Safety policy mandates human approval before any ventilation or cooling actuation; safety alarm recommended immediately.`;
    alternatives.push({
      action_label: 'Auto-Start Ventilation Fan',
      actuator_id: 'ventilation_fan',
      score_note: fanCheck.ok ? 'Hardware available but unsafe' : fanCheck.note,
      rejected_reason:
        prediction.predicted_class === 'FIRE_SUSPECTED'
          ? 'Blocked: airflow can escalate suspected fire.'
          : 'Blocked: non-spark-rated ventilation cannot be assumed safe for raw MQ-2 gas spikes.',
    });
    alternatives.push({
      action_label: 'Activate Cooling System',
      actuator_id: 'cooling_system',
      score_note: 'Insufficient for combustion/gas',
      rejected_reason: 'Cooling alone does not mitigate gas or fire hazards safely.',
    });
  } else if (historical.can_reuse && historical.reusable_response && historical.reusable_response !== 'NONE') {
    const reuseTarget = historical.reusable_response as ActuatorKey;
    const avail = checkActuatorAvail(reuseTarget);
    safetyChecks.push({
      rule: 'Target Actuator Readiness',
      status: avail.ok ? 'PASS' : 'CAUTION',
      detail: avail.note,
    });

    if (avail.ok) {
      decisionMode = 'REUSE_HISTORICAL_POLICY';
      selectedActuator = reuseTarget;
      selectedActionLabel = `Reuse Proven Policy: Activate ${actuatorMap.get(reuseTarget)?.name ?? reuseTarget}`;
      explanation = `Historical Event Intelligence found ${historical.similar_events_found} similar ${prediction.predicted_class} events (threshold ${historical.threshold_required}, mean similarity ${(historical.avg_similarity * 100).toFixed(1)}%) with ${historical.successful_similar_count} verified successes. Reusing ${reuseTarget}.`;
    } else {
      decisionMode = 'NEW_POLICY_RECOMMENDATION';
      selectedActuator = reuseTarget === 'ventilation_fan' && checkActuatorAvail('cooling_system').ok ? 'cooling_system' : reuseTarget;
      selectedActionLabel = `Attempt ${actuatorMap.get(selectedActuator)?.name ?? selectedActuator} (Fallback Checked)`;
      explanation = `Historical policy favored ${reuseTarget}, but ${avail.note} Evaluated fallback readiness and preserved explicit fault transparency.`;
    }
    alternatives.push({
      action_label: 'Activate Safety Alarm',
      actuator_id: 'alarm',
      score_note: 'Higher disruption',
      rejected_reason: 'Proven mitigation actuator preferred before alarm escalation.',
    });
    if (reuseTarget !== 'cooling_system') {
      alternatives.push({
        action_label: 'Activate Cooling System',
        actuator_id: 'cooling_system',
        score_note: 'Higher energy load',
        rejected_reason: 'Historical verified outcomes favored ventilation fan first.',
      });
    }
  } else {
    // New / rare event policy recommendation
    const target = policy?.target_actuator ?? null;
    if (target) {
      const avail = checkActuatorAvail(target);
      safetyChecks.push({
        rule: 'Target Actuator Readiness',
        status: avail.ok ? 'PASS' : 'CAUTION',
        detail: avail.note,
      });
      decisionMode = 'NEW_POLICY_RECOMMENDATION';
      selectedActuator = target;
      selectedActionLabel = `Activate ${actuatorMap.get(target)?.name ?? target}`;
      explanation = `Insufficient validated history for automatic reuse (${historical.reason}). Policy "${policy?.name}" recommends ${selectedActionLabel}.`;
      alternatives.push({
        action_label: 'Hold Without Action',
        actuator_id: 'NONE',
        score_note: 'Leaves hazard unresolved',
        rejected_reason: `Active ${prediction.predicted_class} warrants corrective or alerting action.`,
      });
      if (target !== 'alarm') {
        alternatives.push({
          action_label: 'Trigger Safety Alarm Only',
          actuator_id: 'alarm',
          score_note: 'Alert-only fallback',
          rejected_reason: 'Direct mitigation actuator is preferred when safety gates pass.',
        });
      }
    } else {
      decisionMode = 'NO_ACTION_SAFETY_HOLD';
      selectedActuator = null;
      selectedActionLabel = 'Observe & Log Event';
      explanation = `Policy "${policy?.name ?? 'Default Observation'}" classifies ${prediction.predicted_class} as monitor-only with no automated actuation required.`;
    }
  }

  return {
    id: `dec-${crypto.randomBytes(5).toString('hex')}`,
    event_id: eventId,
    telemetry_id: telemetryId,
    timestamp: new Date().toISOString(),
    predicted_class: prediction.predicted_class,
    prediction_confidence: prediction.confidence,
    decision_mode: decisionMode,
    selected_action_label: selectedActionLabel,
    selected_actuator: selectedActuator,
    requires_human_approval: requiresHumanApproval,
    approval_status: approvalStatus,
    explainability_method: 'structured_policy_trace',
    historical_evaluation: historical,
    alternatives_considered: alternatives,
    safety_checks: safetyChecks,
    sensor_reliability_summary: {
      average_score: avgReliability,
      faulty_sensors: faultySensors,
      unreliable_warning: unreliableWarning,
    },
    decision_explanation: explanation,
    executed: false,
    command_id: null,
    policy_id: policy?.id ?? null,
  };
}
