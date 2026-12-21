import type {
  ActuatorKey,
  EnvironmentalClass,
  EnvironmentalEvent,
  HistoricalEventMatch,
  HistoricalReuseEvaluation,
  SensorHealthRecord,
  TelemetryReading,
} from '../../shared/types';

function normalizeVector(reading: TelemetryReading): number[] {
  const t = ((reading.temperature ?? 23.5) + 10) / 90; // 0..1
  const h = (reading.humidity ?? 50) / 100;
  const g = (reading.gas_level ?? 480) / 4095;
  const a = (reading.air_quality ?? 420) / 4095;
  const m = reading.motion ? 1 : 0;
  const l = reading.light_level ? 1 : 0;
  const s = reading.sound_level ? 1 : 0;
  return [t, h, g, a, m, l, s];
}

export function computeFeatureSimilarity(a: TelemetryReading, b: TelemetryReading): number {
  const va = normalizeVector(a);
  const vb = normalizeVector(b);
  const weights = [0.24, 0.14, 0.22, 0.2, 0.07, 0.07, 0.06];
  let weightedDistSq = 0;
  let weightSum = 0;
  for (let i = 0; i < va.length; i++) {
    const d = va[i] - vb[i];
    weightedDistSq += weights[i] * d * d;
    weightSum += weights[i];
  }
  const rmsDist = Math.sqrt(weightedDistSq / weightSum);
  return Math.max(0, Math.min(1, Number((1 - rmsDist * 2.1).toFixed(4))));
}

export function evaluateHistoricalReuse(
  currentReading: TelemetryReading,
  predictedClass: EnvironmentalClass,
  healthRecords: SensorHealthRecord[],
  historicalEvents: EnvironmentalEvent[],
  config: {
    thresholdRequired: number;
    minSimilarityScore: number;
    requireApprovalForGasHazard: boolean;
  }
): HistoricalReuseEvaluation {
  const minSim = config.minSimilarityScore;
  const avgReliability =
    healthRecords.length > 0
      ? Math.round(healthRecords.reduce((s, r) => s + r.reliability_score, 0) / healthRecords.length)
      : 0;
  const hasFaultySensor = healthRecords.some(
    (r) => r.health_status === 'FAULTY' || r.health_status === 'DISCONNECTED'
  );

  // Rank historical events of matching class or high feature similarity
  const matches: HistoricalEventMatch[] = historicalEvents
    .filter((evt) => evt.event_type !== 'NORMAL')
    .map((evt) => {
      const featureSim = computeFeatureSimilarity(currentReading, evt.telemetry_snapshot);
      const classBonus = evt.event_type === predictedClass ? 0.15 : -0.25;
      const healthBonus = evt.sensor_health_avg >= 80 ? 0.02 : -0.08;
      const combined = Math.max(0, Math.min(1, Number((featureSim + classBonus + healthBonus).toFixed(4))));
      return {
        event_id: evt.id,
        event_type: evt.event_type,
        timestamp: evt.timestamp,
        similarity_score: combined,
        response_used: evt.executed_response,
        verification_outcome: evt.verification_outcome,
        sensor_reliability_avg: evt.sensor_health_avg,
        summary: evt.notes,
      };
    })
    .filter((m) => m.similarity_score >= minSim && m.event_type === predictedClass)
    .sort((a, b) => b.similarity_score - a.similarity_score);

  const successfulMatches = matches.filter(
    (m) =>
      m.verification_outcome === 'SUCCESSFULLY_VERIFIED' &&
      m.response_used !== 'NONE' &&
      m.response_used !== 'HUMAN_APPROVAL'
  );

  const avgSimilarity =
    matches.length > 0
      ? Number((matches.reduce((s, m) => s + m.similarity_score, 0) / matches.length).toFixed(4))
      : 0;

  // Tally most common successful actuator response
  const counts = new Map<string, number>();
  for (const m of successfulMatches) {
    counts.set(m.response_used, (counts.get(m.response_used) ?? 0) + 1);
  }
  let topResponse: ActuatorKey | 'NONE' | null = null;
  let topCount = 0;
  for (const [resp, c] of counts.entries()) {
    if (c > topCount) {
      topCount = c;
      topResponse = resp as ActuatorKey | 'NONE';
    }
  }

  const safetyPermitsAutoReuse = !(
    predictedClass === 'FIRE_SUSPECTED' ||
    predictedClass === 'CRITICAL_ENVIRONMENT' ||
    predictedClass === 'SENSOR_ANOMALY' ||
    (predictedClass === 'GAS_HAZARD' && config.requireApprovalForGasHazard)
  );

  const gateChecks = [
    {
      gate: 'Minimum Similar Event Count',
      passed: matches.length >= config.thresholdRequired,
      detail: `${matches.length} found vs configurable threshold of ${config.thresholdRequired}.`,
    },
    {
      gate: 'Average Feature Similarity',
      passed: matches.length > 0 && avgSimilarity >= minSim,
      detail: matches.length > 0 ? `Mean similarity ${(avgSimilarity * 100).toFixed(1)}% (min ${(minSim * 100).toFixed(0)}%).` : 'No matching events above similarity floor.',
    },
    {
      gate: 'Prior Verification Success',
      passed: successfulMatches.length >= Math.min(config.thresholdRequired, Math.max(1, config.thresholdRequired - 1)),
      detail: `${successfulMatches.length} of ${matches.length} similar events had SUCCESSFULLY_VERIFIED actuator outcomes.`,
    },
    {
      gate: 'Current Sensor Reliability',
      passed: avgReliability >= 75 && !hasFaultySensor,
      detail: hasFaultySensor
        ? `Faulty/disconnected sensor detected (avg reliability ${avgReliability}/100).`
        : `Average reliability ${avgReliability}/100 (acceptable >= 75).`,
    },
    {
      gate: 'Safety Constraint Clearance',
      passed: safetyPermitsAutoReuse,
      detail: safetyPermitsAutoReuse
        ? `Policy permits automated evaluation for ${predictedClass}.`
        : `${predictedClass} prohibits automatic historical reuse; human approval or safety hold required.`,
    },
  ];

  const canReuse = gateChecks.every((g) => g.passed) && topResponse !== null && topResponse !== 'NONE';

  let reason: string;
  if (canReuse) {
    reason = `Validated reuse approved: ${matches.length} similar ${predictedClass} events (avg similarity ${(avgSimilarity * 100).toFixed(1)}%) with ${successfulMatches.length} verified successes using ${topResponse}. All reliability and safety gates passed.`;
  } else {
    const failed = gateChecks.filter((g) => !g.passed).map((g) => g.gate);
    reason = `Historical reuse rejected (${failed.join(', ')}). Falling back to new policy decision evaluation.`;
  }

  return {
    threshold_required: config.thresholdRequired,
    similar_events_found: matches.length,
    successful_similar_count: successfulMatches.length,
    avg_similarity: avgSimilarity,
    reusable_response: canReuse ? topResponse : null,
    can_reuse: canReuse,
    reason,
    gate_checks: gateChecks,
    matches: matches.slice(0, 12),
  };
}
