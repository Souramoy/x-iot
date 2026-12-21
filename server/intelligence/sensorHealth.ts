import crypto from 'crypto';
import type {
  SensorHealthRecord,
  SensorHealthStatus,
  SensorKey,
  TelemetryReading,
} from '../../shared/types';
import { SENSOR_METADATA } from '../../shared/types';

const ALL_KEYS: SensorKey[] = [
  'temperature',
  'humidity',
  'gas_level',
  'air_quality',
  'motion',
  'light_level',
  'sound_level',
];

const MAX_RATE_OF_CHANGE: Record<'temperature' | 'humidity' | 'gas_level' | 'air_quality', number> = {
  temperature: 6.0, // °C per tick
  humidity: 14.0,   // % RH per tick
  gas_level: 850,   // raw ADC per tick
  air_quality: 800, // raw ADC per tick
};

const PLAUSIBLE_RANGE: Record<'temperature' | 'humidity' | 'gas_level' | 'air_quality', [number, number]> = {
  temperature: [-5, 75],
  humidity: [5, 99],
  gas_level: [50, 4050],
  air_quality: [50, 4050],
};

function stdDev(nums: number[]): number {
  if (nums.length < 2) return 0;
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance = nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length;
  return Math.sqrt(variance);
}

export function assessSensorHealth(
  latest: TelemetryReading,
  history: TelemetryReading[],
  staleThresholdSeconds = 12,
  nowMs = Date.now()
): SensorHealthRecord[] {
  const recent = [...history.filter((h) => h.device_id === latest.device_id).slice(-7), latest];
  const ageSeconds = Math.max(0, (nowMs - Date.parse(latest.timestamp)) / 1000);
  const isStale = Number.isFinite(ageSeconds) && ageSeconds > staleThresholdSeconds;

  return ALL_KEYS.map((key): SensorHealthRecord => {
    const meta = SENSOR_METADATA[key];
    const validity = latest.sensor_status[key];
    const value = latest[key];
    const groundTruth = latest.ground_truth ? latest.ground_truth[key] : undefined;

    const evidence: string[] = [];
    const checks: SensorHealthRecord['checks'] = {
      freshness: isStale ? 'FAIL' : 'PASS',
      plausible_range: 'PASS',
      rate_of_change: 'PASS',
      stuck_check: 'PASS',
      noise_check: 'PASS',
      cross_sensor: 'PASS',
    };

    let score = 98;
    let detectedFault: string | null = null;
    let healthStatus: SensorHealthStatus = 'HEALTHY';

    // 1. Freshness
    if (isStale) {
      score -= 45;
      checks.freshness = 'FAIL';
      detectedFault = 'STALE_TELEMETRY';
      evidence.push(`Last reading is ${Math.round(ageSeconds)}s old (threshold: ${staleThresholdSeconds}s).`);
    }

    // 2. Disconnected / missing / invalid
    if (validity === 'DISCONNECTED') {
      return {
        id: `sh-${crypto.randomBytes(4).toString('hex')}`,
        device_id: latest.device_id,
        sensor_key: key,
        timestamp: latest.timestamp,
        health_status: 'DISCONNECTED',
        validity_status: validity,
        reliability_score: 0,
        score_is_heuristic: true,
        detected_fault: 'DISCONNECTED',
        reported_value: null,
        ground_truth_value: groundTruth,
        evidence: [`${meta.label} (${meta.esp32Sensor}, ${meta.esp32Pin}) reported DISCONNECTED with no signal.`],
        checks: { ...checks, plausible_range: 'FAIL' },
      };
    }

    if (validity === 'MISSING' || value === null) {
      // Check intermittency across recent history
      const missingCount = recent.filter((r) => r[key] === null).length;
      return {
        id: `sh-${crypto.randomBytes(4).toString('hex')}`,
        device_id: latest.device_id,
        sensor_key: key,
        timestamp: latest.timestamp,
        health_status: missingCount >= 2 ? 'FAULTY' : 'DEGRADED',
        validity_status: 'MISSING',
        reliability_score: Math.max(10, 45 - missingCount * 10),
        score_is_heuristic: true,
        detected_fault: missingCount >= 2 ? 'INTERMITTENT_MISSING' : 'MISSING_READING',
        reported_value: null,
        ground_truth_value: groundTruth,
        evidence: [
          `${meta.label} value is missing in current packet (never coerced to zero).`,
          `${missingCount} of last ${recent.length} packets were missing for this channel.`,
        ],
        checks: { ...checks, plausible_range: 'FAIL' },
      };
    }

    if (validity === 'INVALID') {
      return {
        id: `sh-${crypto.randomBytes(4).toString('hex')}`,
        device_id: latest.device_id,
        sensor_key: key,
        timestamp: latest.timestamp,
        health_status: 'FAULTY',
        validity_status: 'INVALID',
        reliability_score: 12,
        score_is_heuristic: true,
        detected_fault: 'INVALID_READING',
        reported_value: value,
        ground_truth_value: groundTruth,
        evidence: [`${meta.label} reported an invalid or out-of-spec value: ${String(value)}.`],
        checks: { ...checks, plausible_range: 'FAIL' },
      };
    }

    // 3. Intermittent history check even when current packet is present
    const missingRecent = recent.filter((r) => r[key] === null).length;
    if (missingRecent >= 2) {
      score -= 28;
      detectedFault = detectedFault ?? 'INTERMITTENT_DROPOUTS';
      checks.freshness = 'WARN';
      evidence.push(`${missingRecent} missing readings detected in the last ${recent.length} packets.`);
    }

    // 4. Numeric sensor checks
    if (!meta.isBoolean && typeof value === 'number') {
      const nKey = key as 'temperature' | 'humidity' | 'gas_level' | 'air_quality';
      const [lo, hi] = PLAUSIBLE_RANGE[nKey];
      if (value < lo || value > hi) {
        score -= 40;
        checks.plausible_range = 'FAIL';
        detectedFault = 'IMPLAUSIBLE_VALUE';
        evidence.push(`Reading ${value} ${meta.unit} falls outside plausible range [${lo}, ${hi}].`);
      }

      const numericSeries = recent
        .map((r) => r[nKey])
        .filter((v): v is number => typeof v === 'number');

      // Stuck sensor: >= 5 consecutive strictly identical readings (exact zero variance)
      if (numericSeries.length >= 5) {
        const tail5 = numericSeries.slice(-5);
        const allSame = tail5.every((v) => v === tail5[0]);
        if (allSame) {
          score -= 48;
          checks.stuck_check = 'FAIL';
          detectedFault = 'STUCK_SENSOR';
          evidence.push(`Last 5 readings are strictly identical (${tail5[0]} ${meta.unit}) with zero micro-jitter.`);
        }
      }

      // Rate of change & spike detection
      if (numericSeries.length >= 2) {
        const prev = numericSeries[numericSeries.length - 2];
        const delta = Math.abs(value - prev);
        if (delta > MAX_RATE_OF_CHANGE[nKey]) {
          score -= 34;
          checks.rate_of_change = 'FAIL';
          detectedFault = detectedFault ?? 'ABRUPT_SPIKE_OR_NOISE';
          evidence.push(
            `Single-step delta of ${delta.toFixed(1)} ${meta.unit} exceeds max plausible step ${MAX_RATE_OF_CHANGE[nKey]}.`
          );
        }
      }

      // Noise / volatility check
      if (numericSeries.length >= 5) {
        const sd = stdDev(numericSeries);
        const noiseThreshold =
          nKey === 'temperature' ? 3.5 : nKey === 'humidity' ? 7.5 : 320;
        if (sd > noiseThreshold) {
          score -= 26;
          checks.noise_check = 'WARN';
          detectedFault = detectedFault ?? 'NOISY_CHANNEL';
          evidence.push(`Rolling std deviation (${sd.toFixed(1)} ${meta.unit}) exceeds stability threshold ${noiseThreshold}.`);
        }
      }

      // Simulation ground-truth bias comparison (explicitly transparent when present)
      if (typeof groundTruth === 'number') {
        const bias = value - groundTruth;
        const biasThreshold =
          nKey === 'temperature' ? 4.5 : nKey === 'humidity' ? 10 : 500;
        if (Math.abs(bias) >= biasThreshold) {
          score -= 42;
          checks.cross_sensor = 'FAIL';
          detectedFault = bias > 0 ? 'BIASED_HIGH' : 'BIASED_LOW';
          evidence.push(
            `Reported value (${value} ${meta.unit}) diverges from simulated ground truth (${groundTruth} ${meta.unit}) by ${bias > 0 ? '+' : ''}${bias.toFixed(1)} ${meta.unit}.`
          );
        }
      } else if (nKey === 'temperature' && typeof latest.humidity === 'number') {
        // Hardware cross-sensor sanity check (without ground truth)
        if (value > 45 && latest.humidity > 82 && (latest.gas_level ?? 0) < 700) {
          score -= 18;
          checks.cross_sensor = 'WARN';
          evidence.push('Extreme heat + high humidity with flat MQ-2 reading; verify DHT11 placement and integrity.');
        }
      }
      if (nKey === 'gas_level' && latest.ground_truth === undefined && typeof latest.air_quality === 'number') {
        if (value > 2400 && latest.air_quality < 480) {
          score -= 16;
          checks.cross_sensor = 'WARN';
          evidence.push('MQ-2 raw ADC spiked sharply while MQ-135 remained near baseline; inspect sensor drift or bias.');
        }
      }
    } else if (meta.isBoolean && typeof value === 'boolean') {
      // Digital sensor flip-flop noise check
      const boolSeries = recent
        .map((r) => r[key])
        .filter((v): v is boolean => typeof v === 'boolean');
      let flips = 0;
      for (let i = 1; i < boolSeries.length; i++) {
        if (boolSeries[i] !== boolSeries[i - 1]) flips += 1;
      }
      if (flips >= 3) {
        score -= 28;
        checks.noise_check = 'WARN';
        detectedFault = 'UNSTABLE_DIGITAL_BOUNCE';
        evidence.push(`Digital output toggled ${flips} times across last ${boolSeries.length} packets.`);
      }
      if (typeof groundTruth === 'boolean' && value !== groundTruth) {
        score -= 36;
        checks.cross_sensor = 'FAIL';
        detectedFault = detectedFault ?? 'DIGITAL_STATE_MISMATCH';
        evidence.push(`Reported digital state (${String(value)}) differs from simulated ground truth (${String(groundTruth)}).`);
      }
    }

    // Clamp score 0..100
    score = Math.max(0, Math.min(100, Math.round(score)));

    if (evidence.length === 0) {
      evidence.push(
        `All freshness, range, rate-of-change, and stability checks passed for ${meta.label} (${meta.esp32Sensor}).`
      );
    }

    if (isStale) {
      healthStatus = 'STALE';
    } else if (score < 58) {
      healthStatus = 'FAULTY';
    } else if (score < 82) {
      healthStatus = 'DEGRADED';
    } else {
      healthStatus = 'HEALTHY';
    }

    return {
      id: `sh-${crypto.randomBytes(4).toString('hex')}`,
      device_id: latest.device_id,
      sensor_key: key,
      timestamp: latest.timestamp,
      health_status: healthStatus,
      validity_status: validity,
      reliability_score: score,
      score_is_heuristic: true,
      detected_fault: detectedFault,
      reported_value: value,
      ground_truth_value: groundTruth,
      evidence,
      checks,
    };
  });
}
