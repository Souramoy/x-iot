import crypto from 'crypto';
import type {
  MlPrediction,
  SensorHealthRecord,
  ShapContribution,
  ShapExplanation,
  TelemetryReading,
} from '../../shared/types';
import { ALL_ENVIRONMENTAL_CLASSES, SENSOR_METADATA } from '../../shared/types';
import { FEATURE_ORDER, RandomForestEnvironmentalModel } from './randomForest';

export function explainPredictionWithShap(
  model: RandomForestEnvironmentalModel,
  reading: TelemetryReading,
  prediction: MlPrediction,
  healthRecords: SensorHealthRecord[]
): ShapExplanation {
  const targetIdx = ALL_ENVIRONMENTAL_CLASSES.indexOf(prediction.predicted_class);
  const vector = FEATURE_ORDER.map((k) => prediction.input_features[k]);
  const baseValue = model.baselinePrior[targetIdx] ?? 1 / ALL_ENVIRONMENTAL_CLASSES.length;
  const rawContribs = model.computeTreePathContributions(vector, targetIdx);

  const healthByKey = new Map(healthRecords.map((h) => [h.sensor_key, h]));

  const contributions: ShapContribution[] = FEATURE_ORDER.map((key, idx) => {
    const val = rawContribs[idx];
    const health = healthByKey.get(key)?.health_status ?? 'UNKNOWN';
    const rounded = Number(val.toFixed(4));
    return {
      feature: key,
      label: SENSOR_METADATA[key].label,
      value: reading[key],
      raw_encoded_value: prediction.input_features[key],
      contribution: rounded,
      abs_contribution: Number(Math.abs(rounded).toFixed(4)),
      direction: (rounded > 0.002 ? 'positive' : rounded < -0.002 ? 'negative' : 'neutral') as ShapContribution['direction'],
      sensor_health: health,
    };
  }).sort((a, b) => b.abs_contribution - a.abs_contribution);

  const modelProb = model.predictProbabilitiesVector(vector)[targetIdx] ?? prediction.confidence;
  const reconstructed = Number(
    (baseValue + rawContribs.reduce((sum, c) => sum + c, 0)).toFixed(4)
  );

  // Build sensor caveats if any sensor is degraded/faulty/unavailable
  const sensorCaveats: string[] = [];
  for (const h of healthRecords) {
    if (h.health_status === 'FAULTY' || h.health_status === 'DISCONNECTED' || h.health_status === 'STALE') {
      sensorCaveats.push(
        `${SENSOR_METADATA[h.sensor_key].label} is ${h.health_status} (${h.detected_fault ?? 'integrity warning'}, reliability ${h.reliability_score}/100). Treat its model influence with caution.`
      );
    }
  }

  // Generate grounded natural-language explanation strictly from computed SHAP values
  const positives = contributions.filter((c) => c.contribution > 0.015).slice(0, 2);
  const negatives = contributions.filter((c) => c.contribution < -0.015).slice(0, 1);

  let explanationText: string;
  if (positives.length >= 2) {
    explanationText = `${positives[0].label} (${positives[0].contribution >= 0 ? '+' : ''}${positives[0].contribution.toFixed(3)}) and ${positives[1].label} (${positives[1].contribution >= 0 ? '+' : ''}${positives[1].contribution.toFixed(3)}) contributed most strongly toward the ${prediction.predicted_class} prediction.`;
  } else if (positives.length === 1) {
    explanationText = `${positives[0].label} (${positives[0].contribution >= 0 ? '+' : ''}${positives[0].contribution.toFixed(3)}) contributed most strongly toward the ${prediction.predicted_class} prediction.`;
  } else {
    explanationText = `No single feature dominated; the combined baseline profile aligned with ${prediction.predicted_class} (model probability ${(modelProb * 100).toFixed(1)}%).`;
  }

  if (negatives.length > 0) {
    explanationText += ` ${negatives[0].label} (${negatives[0].contribution.toFixed(3)}) pushed against this class.`;
  }

  if (sensorCaveats.length > 0) {
    explanationText += ` Caution: ${sensorCaveats.length} sensor channel(s) had health warnings during this inference.`;
  }

  return {
    id: `shap-${crypto.randomBytes(5).toString('hex')}`,
    prediction_id: prediction.id,
    telemetry_id: reading.id,
    timestamp: reading.timestamp,
    target_class: prediction.predicted_class,
    base_value: Number(baseValue.toFixed(4)),
    predicted_probability: Number(modelProb.toFixed(4)),
    contributions,
    reconstructed_probability: reconstructed,
    explanation_text: explanationText,
    causality_disclaimer:
      'SHAP values explain how features influenced the Random Forest model probability — they do not prove physical causality or independently diagnose physical sensor faults.',
    sensor_caveats: sensorCaveats,
    method: 'tree_path_shap_rf',
  };
}
