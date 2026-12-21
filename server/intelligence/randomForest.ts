import crypto from 'crypto';
import type {
  ClassProbability,
  EnvironmentalClass,
  MlPrediction,
  ModelEvaluationMetrics,
  SensorHealthRecord,
  SensorKey,
  TelemetryReading,
} from '../../shared/types';
import { ALL_ENVIRONMENTAL_CLASSES, SENSOR_METADATA } from '../../shared/types';

export const FEATURE_ORDER: SensorKey[] = [
  'temperature',
  'humidity',
  'gas_level',
  'air_quality',
  'motion',
  'light_level',
  'sound_level',
];

const CLASS_INDEX = new Map<EnvironmentalClass, number>(
  ALL_ENVIRONMENTAL_CLASSES.map((c, i) => [c, i])
);
const NUM_CLASSES = ALL_ENVIRONMENTAL_CLASSES.length;
const NUM_FEATURES = FEATURE_ORDER.length;

// Seeded PRNG (LCG) for 100% reproducible synthetic dataset + RF training
class SeededRandom {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s * 1664525 + 1013904223) >>> 0;
    return this.s / 0xffffffff;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  int(maxExclusive: number): number {
    return Math.floor(this.next() * maxExclusive);
  }
}

export interface TreeNode {
  isLeaf: boolean;
  classDist: number[]; // probability distribution over NUM_CLASSES
  sampleCount: number;
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

interface DatasetRow {
  features: number[];
  label: number;
}

function giniImpurity(counts: number[], total: number): number {
  if (total === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = counts[i] / total;
    sumSq += p * p;
  }
  return 1 - sumSq;
}

function classDistribution(rows: DatasetRow[]): number[] {
  const counts = new Array<number>(NUM_CLASSES).fill(0);
  for (const r of rows) counts[r.label] += 1;
  const total = rows.length || 1;
  return counts.map((c) => c / total);
}

function buildTree(
  rows: DatasetRow[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  rng: SeededRandom
): TreeNode {
  const dist = classDistribution(rows);
  const maxProb = Math.max(...dist);
  if (depth >= maxDepth || rows.length < minSamplesSplit || maxProb === 1) {
    return { isLeaf: true, classDist: dist, sampleCount: rows.length };
  }

  // Random feature subset: sqrt(NUM_FEATURES) ≈ 3 features per split
  const featureCandidates: number[] = [];
  const pool = FEATURE_ORDER.map((_, idx) => idx);
  const k = Math.max(2, Math.floor(Math.sqrt(NUM_FEATURES)) + 1);
  for (let i = 0; i < k && pool.length > 0; i++) {
    const pickIdx = rng.int(pool.length);
    featureCandidates.push(pool.splice(pickIdx, 1)[0]);
  }

  const parentCounts = new Array<number>(NUM_CLASSES).fill(0);
  for (const r of rows) parentCounts[r.label] += 1;
  const parentGini = giniImpurity(parentCounts, rows.length);

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft: DatasetRow[] = [];
  let bestRight: DatasetRow[] = [];

  for (const fIdx of featureCandidates) {
    const vals = rows.map((r) => r.features[fIdx]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    if (minV === maxV) continue;

    // Sample up to 10 candidate thresholds
    const uniqueSorted = Array.from(new Set(vals)).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(uniqueSorted.length / 10));
    for (let t = 0; t < uniqueSorted.length - 1; t += step) {
      const thresh = (uniqueSorted[t] + uniqueSorted[Math.min(t + 1, uniqueSorted.length - 1)]) / 2;
      const leftCounts = new Array<number>(NUM_CLASSES).fill(0);
      const rightCounts = new Array<number>(NUM_CLASSES).fill(0);
      let leftN = 0;
      let rightN = 0;

      for (const r of rows) {
        if (r.features[fIdx] <= thresh) {
          leftCounts[r.label] += 1;
          leftN += 1;
        } else {
          rightCounts[r.label] += 1;
          rightN += 1;
        }
      }
      if (leftN < 2 || rightN < 2) continue;

      const weightedGini =
        (leftN / rows.length) * giniImpurity(leftCounts, leftN) +
        (rightN / rows.length) * giniImpurity(rightCounts, rightN);
      const gain = parentGini - weightedGini;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = fIdx;
        bestThreshold = thresh;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-5) {
    return { isLeaf: true, classDist: dist, sampleCount: rows.length };
  }

  bestLeft = [];
  bestRight = [];
  for (const r of rows) {
    if (r.features[bestFeature] <= bestThreshold) bestLeft.push(r);
    else bestRight.push(r);
  }

  if (bestLeft.length === 0 || bestRight.length === 0) {
    return { isLeaf: true, classDist: dist, sampleCount: rows.length };
  }

  return {
    isLeaf: false,
    classDist: dist,
    sampleCount: rows.length,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildTree(bestLeft, depth + 1, maxDepth, minSamplesSplit, rng),
    right: buildTree(bestRight, depth + 1, maxDepth, minSamplesSplit, rng),
  };
}

function predictTree(node: TreeNode, features: number[]): number[] {
  let cur = node;
  while (!cur.isLeaf && cur.featureIndex !== undefined && cur.threshold !== undefined) {
    if (features[cur.featureIndex] <= cur.threshold) {
      cur = cur.left ?? cur;
    } else {
      cur = cur.right ?? cur;
    }
  }
  return cur.classDist;
}

/**
 * Generates a reproducible synthetic dataset with documented class definitions.
 * Clearly labeled as synthetic development data — NOT calibrated real-world sensor accuracy.
 */
function generateSyntheticDataset(samplesPerClass = 150, seed = 202612): DatasetRow[] {
  const rng = new SeededRandom(seed);
  const rows: DatasetRow[] = [];

  const push = (
    label: EnvironmentalClass,
    temp: number,
    hum: number,
    gas: number,
    aq: number,
    motion: number,
    light: number,
    sound: number
  ) => {
    rows.push({
      features: [temp, hum, gas, aq, motion, light, sound],
      label: CLASS_INDEX.get(label)!,
    });
  };

  for (let i = 0; i < samplesPerClass; i++) {
    // 1. NORMAL
    push(
      'NORMAL',
      rng.range(19.0, 29.0),
      rng.range(36, 68),
      rng.range(240, 920),
      rng.range(220, 900),
      rng.next() > 0.7 ? 1 : 0,
      1,
      rng.next() > 0.85 ? 1 : 0
    );

    // 2. GAS_HAZARD (high raw MQ-2 ADC, moderate temp)
    push(
      'GAS_HAZARD',
      rng.range(20.0, 34.5),
      rng.range(35, 72),
      rng.range(2200, 3650),
      rng.range(950, 1950),
      rng.next() > 0.5 ? 1 : 0,
      rng.next() > 0.25 ? 1 : 0,
      rng.next() > 0.6 ? 1 : 0
    );

    // 3. POOR_AIR_QUALITY (high raw MQ-135 ADC, safe MQ-2)
    push(
      'POOR_AIR_QUALITY',
      rng.range(21.0, 31.5),
      rng.range(42, 76),
      rng.range(450, 1280),
      rng.range(1850, 3300),
      rng.next() > 0.45 ? 1 : 0,
      1,
      rng.next() > 0.7 ? 1 : 0
    );

    // 4. TEMPERATURE_HAZARD (high temp, moderate gas/aq)
    push(
      'TEMPERATURE_HAZARD',
      rng.range(32.5, 44.5),
      rng.range(26, 62),
      rng.range(350, 1050),
      rng.range(350, 1100),
      rng.next() > 0.4 ? 1 : 0,
      1,
      rng.next() > 0.75 ? 1 : 0
    );

    // 5. HIGH_ACTIVITY (motion + sound both active in normal ambient)
    push(
      'HIGH_ACTIVITY',
      rng.range(20.5, 29.0),
      rng.range(38, 66),
      rng.range(300, 920),
      rng.range(300, 950),
      1,
      1,
      1
    );

    // 6. LOW_LIGHT (dark LDR = 0, otherwise normal)
    push(
      'LOW_LIGHT',
      rng.range(18.5, 28.5),
      rng.range(36, 68),
      rng.range(250, 900),
      rng.range(230, 880),
      rng.next() > 0.3 ? 1 : 0,
      0,
      rng.next() > 0.75 ? 1 : 0
    );

    // 7. FIRE_SUSPECTED (extreme heat + low humidity + high MQ-2 & MQ-135)
    push(
      'FIRE_SUSPECTED',
      rng.range(47.0, 68.0),
      rng.range(10, 33),
      rng.range(2650, 3950),
      rng.range(2450, 3900),
      rng.next() > 0.3 ? 1 : 0,
      rng.next() > 0.3 ? 1 : 0,
      rng.next() > 0.35 ? 1 : 0
    );

    // 8. CRITICAL_ENVIRONMENT (compounded high temp + high humidity + extreme raw MQ)
    push(
      'CRITICAL_ENVIRONMENT',
      rng.range(41.5, 58.0),
      rng.range(72, 96),
      rng.range(3100, 4020),
      rng.range(2950, 4000),
      rng.next() > 0.25 ? 1 : 0,
      rng.next() > 0.5 ? 0 : 1,
      1
    );

    // 9. SENSOR_ANOMALY (implausible extreme out-of-band combinations)
    const variant = i % 3;
    if (variant === 0) {
      push('SENSOR_ANOMALY', rng.range(-8, 4), rng.range(8, 22), rng.range(0, 90), rng.range(0, 90), 0, 1, 0);
    } else if (variant === 1) {
      push('SENSOR_ANOMALY', rng.range(64, 79), rng.range(88, 99), rng.range(0, 120), rng.range(0, 120), 0, 0, 0);
    } else {
      push('SENSOR_ANOMALY', rng.range(18, 28), rng.range(40, 60), rng.range(3850, 4095), rng.range(0, 110), 0, 1, 0);
    }
  }

  return rows;
}

export class RandomForestEnvironmentalModel {
  public readonly modelName = 'Random Forest Environmental Classifier';
  public readonly modelVersion = 'rf-env-v1.0-synth';
  public readonly trees: TreeNode[] = [];
  public readonly evaluation: ModelEvaluationMetrics;
  public readonly baselinePrior: number[];

  constructor(nEstimators = 35, maxDepth = 9, seed = 4242) {
    const dataset = generateSyntheticDataset(150, 202612);
    const rng = new SeededRandom(seed);

    // Stratified 75/25 train/test split
    const train: DatasetRow[] = [];
    const test: DatasetRow[] = [];
    for (let c = 0; c < NUM_CLASSES; c++) {
      const classRows = dataset.filter((r) => r.label === c);
      // Fisher-Yates shuffle
      for (let i = classRows.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        [classRows[i], classRows[j]] = [classRows[j], classRows[i]];
      }
      const splitIdx = Math.floor(classRows.length * 0.75);
      train.push(...classRows.slice(0, splitIdx));
      test.push(...classRows.slice(splitIdx));
    }

    // Train bootstrap Random Forest
    for (let t = 0; t < nEstimators; t++) {
      const bootstrap: DatasetRow[] = [];
      for (let i = 0; i < train.length; i++) {
        bootstrap.push(train[rng.int(train.length)]);
      }
      this.trees.push(buildTree(bootstrap, 0, maxDepth, 4, rng));
    }

    // Average root prior across trees
    this.baselinePrior = new Array<number>(NUM_CLASSES).fill(0);
    for (const tree of this.trees) {
      for (let c = 0; c < NUM_CLASSES; c++) {
        this.baselinePrior[c] += tree.classDist[c] / this.trees.length;
      }
    }

    // Evaluate on held-out test set
    const cm: number[][] = Array.from({ length: NUM_CLASSES }, () =>
      new Array<number>(NUM_CLASSES).fill(0)
    );
    let correct = 0;
    const globalAbsContrib = new Array<number>(NUM_FEATURES).fill(0);

    for (const row of test) {
      const probs = this.predictProbabilitiesVector(row.features);
      let pred = 0;
      for (let c = 1; c < NUM_CLASSES; c++) {
        if (probs[c] > probs[pred]) pred = c;
      }
      cm[row.label][pred] += 1;
      if (pred === row.label) correct += 1;

      // Accumulate mean |SHAP| path contributions for feature importance
      const cVec = this.computeTreePathContributions(row.features, pred);
      for (let f = 0; f < NUM_FEATURES; f++) {
        globalAbsContrib[f] += Math.abs(cVec[f]);
      }
    }

    const perClass = ALL_ENVIRONMENTAL_CLASSES.map((label, c) => {
      const tp = cm[c][c];
      let fp = 0;
      let fn = 0;
      let support = 0;
      for (let i = 0; i < NUM_CLASSES; i++) {
        support += cm[c][i];
        if (i !== c) {
          fn += cm[c][i];
          fp += cm[i][c];
        }
      }
      const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
      const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
      const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
      return {
        label,
        support,
        precision: Number(precision.toFixed(4)),
        recall: Number(recall.toFixed(4)),
        f1: Number(f1.toFixed(4)),
      };
    });

    const macroPrecision = perClass.reduce((s, r) => s + r.precision, 0) / NUM_CLASSES;
    const macroRecall = perClass.reduce((s, r) => s + r.recall, 0) / NUM_CLASSES;
    const macroF1 = perClass.reduce((s, r) => s + r.f1, 0) / NUM_CLASSES;

    const totalImp = globalAbsContrib.reduce((s, v) => s + v, 0) || 1;
    const globalFeatureImportance = FEATURE_ORDER.map((feature, idx) => ({
      feature,
      label: SENSOR_METADATA[feature].label,
      mean_abs_importance: Number((globalAbsContrib[idx] / totalImp).toFixed(4)),
    })).sort((a, b) => b.mean_abs_importance - a.mean_abs_importance);

    this.evaluation = {
      model_name: this.modelName,
      model_version: this.modelVersion,
      trained_at: new Date().toISOString(),
      dataset_label: 'Synthetic Validation Dataset (NOT real-world sensor accuracy)',
      train_samples: train.length,
      test_samples: test.length,
      n_estimators: nEstimators,
      max_depth: maxDepth,
      accuracy: Number((correct / test.length).toFixed(4)),
      macro_precision: Number(macroPrecision.toFixed(4)),
      macro_recall: Number(macroRecall.toFixed(4)),
      macro_f1: Number(macroF1.toFixed(4)),
      classes: [...ALL_ENVIRONMENTAL_CLASSES],
      per_class: perClass,
      confusion_matrix: cm,
      global_feature_importance: globalFeatureImportance,
    };
  }

  public predictProbabilitiesVector(features: number[]): number[] {
    const agg = new Array<number>(NUM_CLASSES).fill(0);
    for (const tree of this.trees) {
      const dist = predictTree(tree, features);
      for (let c = 0; c < NUM_CLASSES; c++) {
        agg[c] += dist[c] / this.trees.length;
      }
    }
    return agg;
  }

  /**
   * Exact Saabas / Tree-path marginal contribution decomposition averaged across all RF trees.
   * Guarantees mathematically: baselinePrior[target] + sum(contributions) === predictedProb[target]
   */
  public computeTreePathContributions(features: number[], targetClassIndex: number): number[] {
    const contrib = new Array<number>(NUM_FEATURES).fill(0);
    const invT = 1 / this.trees.length;

    for (const tree of this.trees) {
      let cur = tree;
      while (!cur.isLeaf && cur.featureIndex !== undefined && cur.threshold !== undefined) {
        const next = features[cur.featureIndex] <= cur.threshold ? cur.left : cur.right;
        if (!next) break;
        const delta = next.classDist[targetClassIndex] - cur.classDist[targetClassIndex];
        contrib[cur.featureIndex] += delta * invT;
        cur = next;
      }
    }
    return contrib;
  }

  public encodeTelemetry(reading: TelemetryReading): {
    vector: number[];
    featureMap: Record<SensorKey, number>;
    unavailable: SensorKey[];
  } {
    const unavailable: SensorKey[] = [];
    // Nominal neutral reference strictly for internal RF vector padding when a sensor is missing;
    // the missing sensor is explicitly tracked and flagged in `unavailable_sensors` & SENSOR_ANOMALY guard.
    const nominalDefaults: Record<SensorKey, number> = {
      temperature: 23.5,
      humidity: 50,
      gas_level: 480,
      air_quality: 420,
      motion: 0,
      light_level: 1,
      sound_level: 0,
    };

    const featureMap = {} as Record<SensorKey, number>;
    const vector: number[] = FEATURE_ORDER.map((key) => {
      const raw = reading[key];
      const status = reading.sensor_status[key];
      if (raw === null || status === 'DISCONNECTED' || status === 'MISSING' || status === 'INVALID') {
        unavailable.push(key);
        featureMap[key] = nominalDefaults[key];
        return nominalDefaults[key];
      }
      const num = typeof raw === 'boolean' ? (raw ? 1 : 0) : raw;
      featureMap[key] = num;
      return num;
    });

    return { vector, featureMap, unavailable };
  }

  public predict(reading: TelemetryReading, healthRecords: SensorHealthRecord[]): MlPrediction {
    const { vector, featureMap, unavailable } = this.encodeTelemetry(reading);
    const probsVec = this.predictProbabilitiesVector(vector);
    const degraded = healthRecords
      .filter((h) => h.health_status === 'FAULTY' || h.health_status === 'DISCONNECTED' || h.health_status === 'DEGRADED')
      .map((h) => h.sensor_key);

    const probabilities: ClassProbability[] = ALL_ENVIRONMENTAL_CLASSES.map((label, idx) => ({
      label,
      probability: Number(probsVec[idx].toFixed(4)),
    })).sort((a, b) => b.probability - a.probability);

    let predictedClass = probabilities[0].label;
    let confidence = probabilities[0].probability;

    // Explicit reliability guard: if primary sensors are faulty/disconnected, never mask as confident NORMAL
    const faultyCount = healthRecords.filter(
      (h) => h.health_status === 'FAULTY' || h.health_status === 'DISCONNECTED'
    ).length;
    if (faultyCount >= 1 && predictedClass === 'NORMAL') {
      predictedClass = 'SENSOR_ANOMALY';
      const anomalyEntry = probabilities.find((p) => p.label === 'SENSOR_ANOMALY');
      confidence = Math.max(0.55, anomalyEntry?.probability ?? 0.55);
    }

    return {
      id: `pred-${crypto.randomBytes(5).toString('hex')}`,
      device_id: reading.device_id,
      telemetry_id: reading.id,
      model_name: this.modelName,
      model_version: this.modelVersion,
      timestamp: reading.timestamp,
      predicted_class: predictedClass,
      confidence: Number(confidence.toFixed(4)),
      probabilities,
      input_features: featureMap,
      unavailable_sensors: unavailable,
      degraded_sensors: degraded,
      metrics_basis: 'synthetic_validation',
    };
  }
}

// Singleton trained model instance (reproducible across server restarts)
let sharedModel: RandomForestEnvironmentalModel | null = null;
export function getEnvironmentalModel(): RandomForestEnvironmentalModel {
  if (!sharedModel) {
    sharedModel = new RandomForestEnvironmentalModel(35, 9, 4242);
  }
  return sharedModel;
}
