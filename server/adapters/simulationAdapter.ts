import crypto from 'crypto';
import type {
  ActuatorState,
  EnvironmentState,
  SensorFaultMode,
  SensorKey,
  SensorValidityStatus,
  SimulationPreset,
  SimulationPresetId,
  SimulationStatusSnapshot,
  TelemetryReading,
} from '../../shared/types';

export const DEFAULT_NORMAL_ENVIRONMENT: EnvironmentState = {
  temperature: 23.5,
  humidity: 50.0,
  gas_level: 480,
  air_quality: 420,
  motion: false,
  light_level: true,
  sound_level: false,
};

export const DEFAULT_FAULTS: Record<SensorKey, SensorFaultMode> = {
  temperature: 'NORMAL',
  humidity: 'NORMAL',
  gas_level: 'NORMAL',
  air_quality: 'NORMAL',
  motion: 'NORMAL',
  light_level: 'NORMAL',
  sound_level: 'NORMAL',
};

export const SIMULATION_PRESETS: SimulationPreset[] = [
  {
    id: 'normal_baseline',
    name: 'Normal Baseline',
    description: 'Calm indoor ambient values with all sensors nominal.',
    environment: { ...DEFAULT_NORMAL_ENVIRONMENT },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'temperature_hazard',
    name: 'Temperature Hazard',
    description: 'Elevated thermal load (~36.2°C) suitable for ventilation fan mitigation and historical reuse demo.',
    environment: {
      temperature: 36.2,
      humidity: 43,
      gas_level: 520,
      air_quality: 495,
      motion: true,
      light_level: true,
      sound_level: false,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'gas_hazard',
    name: 'Gas Hazard (MQ-2)',
    description: 'Sharp spike in raw MQ-2 ADC count requiring safety hold and human approval.',
    environment: {
      temperature: 26.5,
      humidity: 51,
      gas_level: 3050,
      air_quality: 1420,
      motion: false,
      light_level: true,
      sound_level: false,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'poor_air_quality',
    name: 'Poor Air Quality',
    description: 'Elevated raw MQ-135 ADC reading with normal temperature and safe MQ-2 baseline.',
    environment: {
      temperature: 25.4,
      humidity: 58,
      gas_level: 780,
      air_quality: 2450,
      motion: true,
      light_level: true,
      sound_level: false,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'fire_suspected',
    name: 'Fire Suspected',
    description: 'Concurrent high temperature, high raw MQ-2/MQ-135, and low humidity.',
    environment: {
      temperature: 56.0,
      humidity: 22,
      gas_level: 3350,
      air_quality: 3100,
      motion: true,
      light_level: true,
      sound_level: true,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'low_light',
    name: 'Low Light Occupancy',
    description: 'Digital LDR reports dark (false) while ambient conditions remain normal.',
    environment: {
      temperature: 22.8,
      humidity: 49,
      gas_level: 440,
      air_quality: 400,
      motion: true,
      light_level: false,
      sound_level: false,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'high_activity',
    name: 'High Activity',
    description: 'Concurrent PIR motion and LM393 sound detection in an otherwise nominal room.',
    environment: {
      temperature: 24.4,
      humidity: 52,
      gas_level: 500,
      air_quality: 470,
      motion: true,
      light_level: true,
      sound_level: true,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'critical_environment',
    name: 'Critical Environment',
    description: 'Compounded temperature, humidity, gas, and air-quality hazard exceeding safe bounds.',
    environment: {
      temperature: 47.5,
      humidity: 86,
      gas_level: 3750,
      air_quality: 3600,
      motion: true,
      light_level: false,
      sound_level: true,
    },
    faults: { ...DEFAULT_FAULTS },
  },
  {
    id: 'sensor_fault_demo',
    name: 'Sensor Fault Demo',
    description: 'Normal ground truth (24°C) while temperature sensor is biased +18°C to expose divergence.',
    environment: {
      temperature: 24.0,
      humidity: 50,
      gas_level: 470,
      air_quality: 410,
      motion: false,
      light_level: true,
      sound_level: false,
    },
    faults: {
      ...DEFAULT_FAULTS,
      temperature: 'BIASED_HIGH',
    },
  },
];

export class SimulationDataAdapter {
  private running = true;
  private tickCount = 0;
  private groundTruth: EnvironmentState = { ...DEFAULT_NORMAL_ENVIRONMENT };
  private faults: Record<SensorKey, SensorFaultMode> = { ...DEFAULT_FAULTS };
  private stuckValues: Partial<Record<SensorKey, number | boolean>> = {};
  private activePreset = 'normal_baseline';
  private lastTickAt: string | null = null;
  private rngSeed = 1337;

  private nextNoise(): number {
    // Deterministic small jitter around persistent manual values
    this.rngSeed = (this.rngSeed * 1664525 + 1013904223) >>> 0;
    return this.rngSeed / 0xffffffff;
  }

  private signedJitter(amplitude: number): number {
    return (this.nextNoise() * 2 - 1) * amplitude;
  }

  public start(): void {
    this.running = true;
  }

  public pause(): void {
    this.running = false;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public resetAll(): void {
    this.tickCount = 0;
    this.groundTruth = { ...DEFAULT_NORMAL_ENVIRONMENT };
    this.faults = { ...DEFAULT_FAULTS };
    this.stuckValues = {};
    this.activePreset = 'normal_baseline';
  }

  public resetEnvironment(): void {
    this.groundTruth = { ...DEFAULT_NORMAL_ENVIRONMENT };
    this.activePreset = 'normal_baseline';
  }

  public updateEnvironment(partial: Partial<EnvironmentState>): EnvironmentState {
    if (typeof partial.temperature === 'number' && Number.isFinite(partial.temperature)) {
      this.groundTruth.temperature = Math.min(80, Math.max(-10, Number(partial.temperature.toFixed(1))));
    }
    if (typeof partial.humidity === 'number' && Number.isFinite(partial.humidity)) {
      this.groundTruth.humidity = Math.min(100, Math.max(0, Number(partial.humidity.toFixed(1))));
    }
    if (typeof partial.gas_level === 'number' && Number.isFinite(partial.gas_level)) {
      this.groundTruth.gas_level = Math.round(Math.min(4095, Math.max(0, partial.gas_level)));
    }
    if (typeof partial.air_quality === 'number' && Number.isFinite(partial.air_quality)) {
      this.groundTruth.air_quality = Math.round(Math.min(4095, Math.max(0, partial.air_quality)));
    }
    if (typeof partial.motion === 'boolean') {
      this.groundTruth.motion = partial.motion;
    }
    if (typeof partial.light_level === 'boolean') {
      this.groundTruth.light_level = partial.light_level;
    }
    if (typeof partial.sound_level === 'boolean') {
      this.groundTruth.sound_level = partial.sound_level;
    }
    this.activePreset = 'custom';
    return { ...this.groundTruth };
  }

  public setSensorFault(sensor: SensorKey, mode: SensorFaultMode): void {
    this.faults[sensor] = mode;
    if (mode === 'STUCK') {
      this.stuckValues[sensor] = this.groundTruth[sensor];
    } else {
      delete this.stuckValues[sensor];
    }
  }

  public applyPreset(presetId: SimulationPresetId): SimulationPreset | null {
    const preset = SIMULATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return null;
    this.groundTruth = { ...preset.environment };
    this.faults = { ...DEFAULT_FAULTS, ...(preset.faults ?? {}) };
    this.stuckValues = {};
    this.activePreset = preset.id;
    return preset;
  }

  public applyActuatorPhysics(actuators: ActuatorState[]): void {
    const fan = actuators.find((a) => a.id === 'ventilation_fan');
    const cooling = actuators.find((a) => a.id === 'cooling_system');
    const lighting = actuators.find((a) => a.id === 'lighting');

    if (fan && fan.is_active && fan.installed && fan.operational_status === 'OPERATIONAL') {
      // Gradual cooling & air exchange toward baseline (never instant teleport)
      if (this.groundTruth.temperature > 23.5) {
        this.groundTruth.temperature = Number(Math.max(23.5, this.groundTruth.temperature - 0.55).toFixed(1));
      }
      if (this.groundTruth.gas_level > 520) {
        this.groundTruth.gas_level = Math.round(Math.max(520, this.groundTruth.gas_level - 135));
      }
      if (this.groundTruth.air_quality > 460) {
        this.groundTruth.air_quality = Math.round(Math.max(460, this.groundTruth.air_quality - 140));
      }
      if (this.groundTruth.humidity > 52) {
        this.groundTruth.humidity = Number(Math.max(52, this.groundTruth.humidity - 0.8).toFixed(1));
      }
    }

    if (cooling && cooling.is_active && cooling.installed && cooling.operational_status === 'OPERATIONAL') {
      if (this.groundTruth.temperature > 22.0) {
        this.groundTruth.temperature = Number(Math.max(22.0, this.groundTruth.temperature - 0.95).toFixed(1));
      }
    }

    if (lighting && lighting.is_active && lighting.installed && lighting.operational_status === 'OPERATIONAL') {
      this.groundTruth.light_level = true;
    }
  }

  private applyFaultNumeric(
    key: 'temperature' | 'humidity' | 'gas_level' | 'air_quality',
    truth: number,
    jitterAmp: number,
    biasDelta: number,
    noiseAmp: number,
    spikeDelta: number,
    minVal: number,
    maxVal: number,
    roundInt: boolean
  ): { value: number | null; status: SensorValidityStatus } {
    const mode = this.faults[key];
    const fmt = (v: number) =>
      roundInt ? Math.round(Math.min(maxVal, Math.max(minVal, v))) : Number(Math.min(maxVal, Math.max(minVal, v)).toFixed(1));

    if (mode === 'DISCONNECTED') {
      return { value: null, status: 'DISCONNECTED' };
    }
    if (mode === 'INTERMITTENT') {
      if (this.tickCount % 2 === 0) {
        return { value: null, status: 'MISSING' };
      }
      return { value: fmt(truth + this.signedJitter(jitterAmp)), status: 'VALID' };
    }
    if (mode === 'STUCK') {
      if (typeof this.stuckValues[key] !== 'number') {
        this.stuckValues[key] = truth;
      }
      return { value: fmt(this.stuckValues[key] as number), status: 'VALID' };
    }
    if (mode === 'BIASED_HIGH') {
      return { value: fmt(truth + biasDelta + this.signedJitter(jitterAmp)), status: 'VALID' };
    }
    if (mode === 'BIASED_LOW') {
      return { value: fmt(truth - biasDelta + this.signedJitter(jitterAmp)), status: 'VALID' };
    }
    if (mode === 'NOISY') {
      return { value: fmt(truth + this.signedJitter(noiseAmp)), status: 'VALID' };
    }
    if (mode === 'RANDOM_SPIKES') {
      const spike = this.nextNoise() > 0.52 ? spikeDelta * (this.nextNoise() > 0.35 ? 1 : -1) : 0;
      return { value: fmt(truth + spike + this.signedJitter(jitterAmp)), status: 'VALID' };
    }
    return { value: fmt(truth + this.signedJitter(jitterAmp)), status: 'VALID' };
  }

  private applyFaultBoolean(
    key: 'motion' | 'light_level' | 'sound_level',
    truth: boolean
  ): { value: boolean | null; status: SensorValidityStatus } {
    const mode = this.faults[key];
    if (mode === 'DISCONNECTED') {
      return { value: null, status: 'DISCONNECTED' };
    }
    if (mode === 'INTERMITTENT' && this.tickCount % 2 === 0) {
      return { value: null, status: 'MISSING' };
    }
    if (mode === 'STUCK') {
      if (typeof this.stuckValues[key] !== 'boolean') {
        this.stuckValues[key] = truth;
      }
      return { value: this.stuckValues[key] as boolean, status: 'VALID' };
    }
    if (mode === 'BIASED_HIGH') {
      return { value: true, status: 'VALID' };
    }
    if (mode === 'BIASED_LOW') {
      return { value: false, status: 'VALID' };
    }
    if (mode === 'NOISY' || mode === 'RANDOM_SPIKES') {
      const flip = this.nextNoise() > 0.45;
      return { value: flip ? !truth : truth, status: 'VALID' };
    }
    return { value: truth, status: 'VALID' };
  }

  public generateReading(actuators?: ActuatorState[]): TelemetryReading {
    this.tickCount += 1;
    if (actuators) {
      this.applyActuatorPhysics(actuators);
    }

    const truth: EnvironmentState = { ...this.groundTruth };
    const t = this.applyFaultNumeric('temperature', truth.temperature, 0.15, 18.0, 9.5, 24.0, -10, 80, false);
    const h = this.applyFaultNumeric('humidity', truth.humidity, 0.4, 28.0, 18.0, 32.0, 0, 100, false);
    const g = this.applyFaultNumeric('gas_level', truth.gas_level, 14, 1650, 720, 1950, 0, 4095, true);
    const aq = this.applyFaultNumeric('air_quality', truth.air_quality, 12, 1600, 680, 1800, 0, 4095, true);
    const m = this.applyFaultBoolean('motion', truth.motion);
    const l = this.applyFaultBoolean('light_level', truth.light_level);
    const s = this.applyFaultBoolean('sound_level', truth.sound_level);

    const timestamp = new Date().toISOString();
    this.lastTickAt = timestamp;

    return {
      id: `tel-sim-${crypto.randomBytes(5).toString('hex')}`,
      schema_version: '1.0',
      device_id: 'sim_node_01',
      source: 'simulation',
      timestamp,
      temperature: t.value,
      humidity: h.value,
      gas_level: g.value,
      air_quality: aq.value,
      motion: m.value,
      light_level: l.value,
      sound_level: s.value,
      sensor_status: {
        temperature: t.status,
        humidity: h.status,
        gas_level: g.status,
        air_quality: aq.status,
        motion: m.status,
        light_level: l.status,
        sound_level: s.status,
      },
      ground_truth: truth,
      injected_faults: { ...this.faults },
      metadata: {
        calibration_status: 'simulated_baseline',
        esp32_pin_map_version: '1.0',
      },
    };
  }

  public getStatus(): SimulationStatusSnapshot {
    return {
      running: this.running,
      tick_count: this.tickCount,
      ground_truth: { ...this.groundTruth },
      faults: { ...this.faults },
      active_preset: this.activePreset,
      last_tick_at: this.lastTickAt,
    };
  }
}
