import crypto from 'crypto';
import type {
  Esp32RawPayload,
  HardwareStatus,
  SensorKey,
  SensorValidityStatus,
  TelemetryReading,
} from '../../shared/types';

export interface Esp32ValidationResult {
  valid: boolean;
  errors: string[];
  normalized: TelemetryReading | null;
}

export function normalizeEsp32Payload(raw: unknown): Esp32ValidationResult {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['Payload must be a JSON object.'], normalized: null };
  }

  const p = raw as Esp32RawPayload;
  if (!p.device_id || typeof p.device_id !== 'string' || p.device_id.trim().length === 0) {
    errors.push('Missing or invalid string device_id.');
  }
  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }

  const sensor_status: Record<SensorKey, SensorValidityStatus> = {
    temperature: 'MISSING',
    humidity: 'MISSING',
    gas_level: 'MISSING',
    air_quality: 'MISSING',
    motion: 'MISSING',
    light_level: 'MISSING',
    sound_level: 'MISSING',
  };

  let temperature: number | null = null;
  if (p.temperature === null || p.temperature === undefined) {
    sensor_status.temperature = 'MISSING';
  } else if (typeof p.temperature === 'number' && Number.isFinite(p.temperature)) {
    // DHT11 plausible range check; out-of-range flagged INVALID rather than coerced to 0
    if (p.temperature >= -20 && p.temperature <= 80) {
      temperature = Number(p.temperature.toFixed(1));
      sensor_status.temperature = 'VALID';
    } else {
      temperature = p.temperature;
      sensor_status.temperature = 'INVALID';
      errors.push(`DHT11 temperature out of plausible range: ${p.temperature}`);
    }
  } else {
    sensor_status.temperature = 'INVALID';
    errors.push('temperature must be a finite number or null.');
  }

  let humidity: number | null = null;
  if (p.humidity === null || p.humidity === undefined) {
    sensor_status.humidity = 'MISSING';
  } else if (typeof p.humidity === 'number' && Number.isFinite(p.humidity)) {
    if (p.humidity >= 0 && p.humidity <= 100) {
      humidity = Number(p.humidity.toFixed(1));
      sensor_status.humidity = 'VALID';
    } else {
      humidity = p.humidity;
      sensor_status.humidity = 'INVALID';
      errors.push(`DHT11 humidity out of plausible range: ${p.humidity}`);
    }
  } else {
    sensor_status.humidity = 'INVALID';
    errors.push('humidity must be a finite number or null.');
  }

  let gas_level: number | null = null;
  if (p.mq2 === null || p.mq2 === undefined) {
    sensor_status.gas_level = 'MISSING';
  } else if (typeof p.mq2 === 'number' && Number.isFinite(p.mq2)) {
    if (p.mq2 >= 0 && p.mq2 <= 4095) {
      gas_level = Math.round(p.mq2);
      sensor_status.gas_level = 'VALID';
    } else {
      gas_level = p.mq2;
      sensor_status.gas_level = 'INVALID';
      errors.push(`MQ-2 raw ADC count out of 12-bit bounds (0..4095): ${p.mq2}`);
    }
  } else {
    sensor_status.gas_level = 'INVALID';
    errors.push('mq2 must be a finite raw ADC number or null.');
  }

  let air_quality: number | null = null;
  if (p.mq135 === null || p.mq135 === undefined) {
    sensor_status.air_quality = 'MISSING';
  } else if (typeof p.mq135 === 'number' && Number.isFinite(p.mq135)) {
    if (p.mq135 >= 0 && p.mq135 <= 4095) {
      air_quality = Math.round(p.mq135);
      sensor_status.air_quality = 'VALID';
    } else {
      air_quality = p.mq135;
      sensor_status.air_quality = 'INVALID';
      errors.push(`MQ-135 raw ADC count out of 12-bit bounds (0..4095): ${p.mq135}`);
    }
  } else {
    sensor_status.air_quality = 'INVALID';
    errors.push('mq135 must be a finite raw ADC number or null.');
  }

  const parseBool = (val: unknown, key: SensorKey): boolean | null => {
    if (val === null || val === undefined) {
      sensor_status[key] = 'MISSING';
      return null;
    }
    if (typeof val === 'boolean') {
      sensor_status[key] = 'VALID';
      return val;
    }
    sensor_status[key] = 'INVALID';
    errors.push(`${key} must be a boolean or null.`);
    return null;
  };

  const motion = parseBool(p.pir, 'motion');
  const light_level = parseBool(p.ldr, 'light_level');
  const sound_level = parseBool(p.sound, 'sound_level');

  const timestamp =
    typeof p.timestamp === 'string' && !Number.isNaN(Date.parse(p.timestamp))
      ? new Date(p.timestamp).toISOString()
      : new Date().toISOString();

  return {
    valid: true,
    errors,
    normalized: {
      id: `tel-hw-${crypto.randomBytes(5).toString('hex')}`,
      schema_version: '1.0',
      device_id: p.device_id.trim(),
      source: 'hardware',
      timestamp,
      temperature,
      humidity,
      gas_level,
      air_quality,
      motion,
      light_level,
      sound_level,
      sensor_status,
      metadata: {
        esp32_pin_map_version: '1.0',
        calibration_status: 'uncalibrated_raw_adc',
        note: 'MQ-2 and MQ-135 represent raw 12-bit ADC readings, not calibrated ppm.',
      },
    },
  };
}

export class HardwareDataAdapter {
  private lastSuccessfulAt: string | null = null;
  private lastError: string | null = null;
  private latestTelemetry: TelemetryReading | null = null;
  private history: TelemetryReading[] = [];
  private ingestedCount = 0;

  public getConfig() {
    return {
      apiUrl: (process.env.HARDWARE_API_URL || '').trim(),
      apiKey: (process.env.HARDWARE_API_KEY || '').trim(),
      deviceId: (process.env.HARDWARE_DEVICE_ID || 'esp32_01').trim(),
      pollIntervalMs: Number(process.env.HARDWARE_POLL_INTERVAL_MS || 2500),
    };
  }

  public ingestPush(raw: unknown): Esp32ValidationResult {
    const result = normalizeEsp32Payload(raw);
    if (!result.valid || !result.normalized) {
      this.lastError = result.errors.join(' ');
      return result;
    }
    this.recordReading(result.normalized);
    return result;
  }

  private recordReading(reading: TelemetryReading): void {
    this.latestTelemetry = reading;
    this.lastSuccessfulAt = reading.timestamp;
    this.lastError = null;
    this.ingestedCount += 1;
    this.history.push(reading);
    if (this.history.length > 100) {
      this.history = this.history.slice(-100);
    }
  }

  public async pollExternalApi(): Promise<{ reading: TelemetryReading | null; error: string | null }> {
    const cfg = this.getConfig();
    if (!cfg.apiUrl) {
      return {
        reading: null,
        error: 'External HARDWARE_API_URL is not configured. Waiting for ESP32 REST push or external API configuration.',
      };
    }

    try {
      const target = new URL('/api/telemetry/latest', cfg.apiUrl);
      target.searchParams.set('device_id', cfg.deviceId);
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (cfg.apiKey) {
        headers['x-api-key'] = cfg.apiKey;
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);
      const resp = await fetch(target.toString(), { headers, signal: controller.signal });
      clearTimeout(timeout);

      if (!resp.ok) {
        const msg = `Hardware API returned HTTP ${resp.status}.`;
        this.lastError = msg;
        return { reading: null, error: msg };
      }

      const json = await resp.json();
      const normalized = normalizeEsp32Payload(json);
      if (!normalized.valid || !normalized.normalized) {
        this.lastError = normalized.errors.join(' ');
        return { reading: null, error: this.lastError };
      }

      this.recordReading(normalized.normalized);
      return { reading: normalized.normalized, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach hardware REST API.';
      this.lastError = msg;
      return { reading: null, error: msg };
    }
  }

  public getLatest(deviceId?: string): TelemetryReading | null {
    if (!this.latestTelemetry) return null;
    if (deviceId && this.latestTelemetry.device_id !== deviceId) {
      return this.history.filter((r) => r.device_id === deviceId).at(-1) ?? null;
    }
    return this.latestTelemetry;
  }

  public getHistory(deviceId?: string, limit = 50): TelemetryReading[] {
    const filtered = deviceId ? this.history.filter((r) => r.device_id === deviceId) : this.history;
    return filtered.slice(-Math.max(1, Math.min(200, limit)));
  }

  public getStatus(staleThresholdSeconds = 12, nowMs = Date.now()): HardwareStatus {
    const cfg = this.getConfig();
    const configured = Boolean(cfg.apiUrl);
    let secondsSinceLast: number | null = null;
    if (this.lastSuccessfulAt) {
      secondsSinceLast = Math.max(0, Math.round((nowMs - Date.parse(this.lastSuccessfulAt)) / 1000));
    }

    let connection_state: HardwareStatus['connection_state'] = 'DISCONNECTED';
    if (!this.lastSuccessfulAt) {
      connection_state = configured ? 'DISCONNECTED' : 'DISCONNECTED';
    } else if (secondsSinceLast !== null && secondsSinceLast > staleThresholdSeconds) {
      connection_state = 'STALE_DATA';
    } else {
      connection_state = 'CONNECTED';
    }

    return {
      connection_state,
      configured,
      device_id: cfg.deviceId,
      api_url_configured: Boolean(cfg.apiUrl),
      api_key_configured: Boolean(cfg.apiKey),
      poll_interval_ms: cfg.pollIntervalMs,
      last_successful_reading_at: this.lastSuccessfulAt,
      seconds_since_last_reading: secondsSinceLast,
      last_error: this.lastError ?? (!configured && !this.lastSuccessfulAt ? 'Hardware REST API URL not configured and no ESP32 telemetry received yet.' : null),
      latest_telemetry: this.latestTelemetry,
      ingested_count: this.ingestedCount,
    };
  }
}
