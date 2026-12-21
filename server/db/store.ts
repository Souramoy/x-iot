import fs from 'fs';
import path from 'path';
import type {
  ActuatorCommand,
  ActuatorState,
  AutonomousDecision,
  EnvironmentalEvent,
  IncidentReport,
  MlPrediction,
  NotificationRecord,
  ResponsePolicy,
  ResponseVerification,
  SensorHealthRecord,
  SensorKey,
  ShapExplanation,
  SystemConfiguration,
  TelemetryReading,
} from '../../shared/types';
import { SENSOR_METADATA } from '../../shared/types';

export interface DeviceRecord {
  id: string;
  name: string;
  source: 'simulation' | 'hardware';
  esp32_board: string;
  created_at: string;
  last_seen_at: string | null;
}

export interface SensorRecord {
  id: string;
  device_id: string;
  sensor_key: SensorKey;
  esp32_sensor: string;
  esp32_pin: string;
  unit: string;
  is_raw_adc: boolean;
  calibration_note: string;
}

export interface HistoricalMatchRecord {
  id: string;
  event_id: string;
  matched_event_id: string;
  similarity_score: number;
  created_at: string;
}

export interface XiotDatabase {
  devices: DeviceRecord[];
  sensors: SensorRecord[];
  telemetry_readings: TelemetryReading[];
  sensor_health_records: SensorHealthRecord[];
  environmental_events: EnvironmentalEvent[];
  ml_predictions: MlPrediction[];
  shap_explanations: ShapExplanation[];
  historical_event_matches: HistoricalMatchRecord[];
  response_policies: ResponsePolicy[];
  autonomous_decisions: AutonomousDecision[];
  actuators: ActuatorState[];
  actuator_commands: ActuatorCommand[];
  response_verifications: ResponseVerification[];
  incident_reports: IncidentReport[];
  notifications: NotificationRecord[];
  system_configurations: SystemConfiguration;
}

const DB_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DB_DIR, 'xiot_db.json');

function makeDefaultActuators(): ActuatorState[] {
  return [
    {
      id: 'ventilation_fan',
      name: 'Ventilation Fan',
      description: 'Exhaust and circulation fan for thermal buildup and stale indoor air.',
      installed: true,
      operational_status: 'OPERATIONAL',
      fault_mode: 'OPERATIONAL',
      is_active: false,
      is_simulated: true,
      response_delay_sec: 2,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null,
    },
    {
      id: 'cooling_system',
      name: 'Cooling System',
      description: 'Active HVAC cooling unit for elevated ambient temperature.',
      installed: true,
      operational_status: 'OPERATIONAL',
      fault_mode: 'OPERATIONAL',
      is_active: false,
      is_simulated: true,
      response_delay_sec: 3,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null,
    },
    {
      id: 'lighting',
      name: 'Zone Lighting',
      description: 'Automated LED illumination relay triggered for dark occupied zones.',
      installed: true,
      operational_status: 'OPERATIONAL',
      fault_mode: 'OPERATIONAL',
      is_active: false,
      is_simulated: true,
      response_delay_sec: 1,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null,
    },
    {
      id: 'alarm',
      name: 'Safety Alarm',
      description: 'Audible/visual safety alert buzzer requiring human inspection.',
      installed: true,
      operational_status: 'OPERATIONAL',
      fault_mode: 'OPERATIONAL',
      is_active: false,
      is_simulated: true,
      response_delay_sec: 1,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null,
    },
  ];
}

function makeDefaultPolicies(): ResponsePolicy[] {
  return [
    {
      id: 'pol-temp-vent',
      event_class: 'TEMPERATURE_HAZARD',
      name: 'Thermal Ventilation Response',
      target_actuator: 'ventilation_fan',
      action_mode: 'AUTO_ELIGIBLE',
      safety_constraints: [
        'Temperature sensor reliability score must be >= 60.',
        'Ventilation fan must be installed and operational.',
        'Escalate to cooling system or alarm if unresolved.',
      ],
      description: 'Activate ventilation fan to gradually reduce elevated ambient temperature.',
      success_count: 8,
      failure_count: 0,
      last_used_at: '2026-12-19T14:20:00.000Z',
    },
    {
      id: 'pol-air-vent',
      event_class: 'POOR_AIR_QUALITY',
      name: 'Air Exchange Ventilation',
      target_actuator: 'ventilation_fan',
      action_mode: 'AUTO_ELIGIBLE',
      safety_constraints: [
        'MQ-135 sensor must be valid (raw ADC count, not calibrated ppm).',
        'Do not actuate if gas hazard (MQ-2 spike) co-occurs without safety review.',
      ],
      description: 'Increase air circulation when raw MQ-135 readings stay elevated.',
      success_count: 4,
      failure_count: 1,
      last_used_at: '2026-12-18T11:05:00.000Z',
    },
    {
      id: 'pol-low-light',
      event_class: 'LOW_LIGHT',
      name: 'Zone Illumination Relay',
      target_actuator: 'lighting',
      action_mode: 'AUTO_ELIGIBLE',
      safety_constraints: [
        'LDR sensor must report VALID dark state (false).',
        'Lighting actuator must be installed and operational.',
      ],
      description: 'Enable zone lighting when dark conditions coincide with active monitoring.',
      success_count: 5,
      failure_count: 0,
      last_used_at: '2026-12-17T19:42:00.000Z',
    },
    {
      id: 'pol-gas-safety',
      event_class: 'GAS_HAZARD',
      name: 'Gas Hazard Safeguard Policy',
      target_actuator: 'alarm',
      action_mode: 'REQUIRE_APPROVAL',
      safety_constraints: [
        'NEVER automatically energize non-spark-rated fans on suspected combustible gas.',
        'Require human approval before physical ventilation actuation.',
        'Alert operator via alarm/notification with raw MQ-2 ADC disclaimer.',
      ],
      description: 'Raise safety alert and request human approval before ventilation actuation.',
      success_count: 2,
      failure_count: 0,
      last_used_at: '2026-12-16T08:15:00.000Z',
    },
    {
      id: 'pol-fire-safety',
      event_class: 'FIRE_SUSPECTED',
      name: 'Fire Suspected Emergency Policy',
      target_actuator: 'alarm',
      action_mode: 'REQUIRE_APPROVAL',
      safety_constraints: [
        'Do NOT run ventilation fan automatically (may supply oxygen to flames).',
        'Activate audible safety alarm and escalate immediately to operators.',
      ],
      description: 'Emergency safety alarm hold requiring human fire-response verification.',
      success_count: 1,
      failure_count: 0,
      last_used_at: '2026-12-12T22:10:00.000Z',
    },
    {
      id: 'pol-critical-safety',
      event_class: 'CRITICAL_ENVIRONMENT',
      name: 'Critical Compound Hazard Hold',
      target_actuator: 'alarm',
      action_mode: 'REQUIRE_APPROVAL',
      safety_constraints: [
        'Multiple hazards detected concurrently; prohibit unapproved automated mitigation.',
        'Issue critical operator escalation immediately.',
      ],
      description: 'Safety alarm with mandatory human confirmation for multi-hazard incidents.',
      success_count: 1,
      failure_count: 0,
      last_used_at: '2026-12-10T16:40:00.000Z',
    },
    {
      id: 'pol-high-activity',
      event_class: 'HIGH_ACTIVITY',
      name: 'High Activity Observation Policy',
      target_actuator: null,
      action_mode: 'MONITOR_ONLY',
      safety_constraints: ['Log event without actuating emergency hardware.'],
      description: 'Record motion and sound activity cluster for situational awareness.',
      success_count: 3,
      failure_count: 0,
      last_used_at: '2026-12-15T10:30:00.000Z',
    },
    {
      id: 'pol-sensor-anomaly',
      event_class: 'SENSOR_ANOMALY',
      name: 'Sensor Reliability Hold',
      target_actuator: null,
      action_mode: 'MONITOR_ONLY',
      safety_constraints: [
        'Do NOT trust faulty/stuck/disconnected readings for autonomous physical actuation.',
        'Alert maintenance team with sensor health evidence.',
      ],
      description: 'Suspend automated environmental response while sensor integrity is degraded.',
      success_count: 4,
      failure_count: 0,
      last_used_at: '2026-12-14T13:18:00.000Z',
    },
  ];
}

function makeSeedTelemetry(
  id: string,
  timestamp: string,
  temp: number,
  humidity: number,
  gas: number,
  aq: number,
  motion: boolean,
  light: boolean,
  sound: boolean
): TelemetryReading {
  return {
    id,
    schema_version: '1.0',
    device_id: 'sim_node_01',
    source: 'simulation',
    timestamp,
    temperature: temp,
    humidity,
    gas_level: gas,
    air_quality: aq,
    motion,
    light_level: light,
    sound_level: sound,
    sensor_status: {
      temperature: 'VALID',
      humidity: 'VALID',
      gas_level: 'VALID',
      air_quality: 'VALID',
      motion: 'VALID',
      light_level: 'VALID',
      sound_level: 'VALID',
    },
    metadata: {
      calibration_status: 'simulated_baseline',
      note: 'Historical simulated demonstration event (seed record).',
    },
  };
}

function makeSeedEvents(): EnvironmentalEvent[] {
  const tempEvents: EnvironmentalEvent[] = [
    { t: 35.8, h: 44, g: 520, a: 490, d: '2026-12-19T14:20:00.000Z' },
    { t: 36.4, h: 42, g: 540, a: 510, d: '2026-12-18T15:10:00.000Z' },
    { t: 34.9, h: 46, g: 505, a: 475, d: '2026-12-17T13:55:00.000Z' },
    { t: 37.1, h: 41, g: 560, a: 525, d: '2026-12-16T16:02:00.000Z' },
    { t: 35.2, h: 45, g: 510, a: 485, d: '2026-12-15T14:40:00.000Z' },
    { t: 36.9, h: 43, g: 530, a: 505, d: '2026-12-14T15:25:00.000Z' },
    { t: 35.5, h: 47, g: 495, a: 470, d: '2026-12-13T12:18:00.000Z' },
    { t: 36.1, h: 44, g: 515, a: 495, d: '2026-12-12T14:05:00.000Z' },
  ].map((row, idx) => ({
    id: `evt-seed-temp-${idx + 1}`,
    device_id: 'sim_node_01',
    source: 'simulation',
    event_type: 'TEMPERATURE_HAZARD',
    timestamp: row.d,
    telemetry_snapshot: makeSeedTelemetry(
      `tel-seed-temp-${idx + 1}`,
      row.d,
      row.t,
      row.h,
      row.g,
      row.a,
      true,
      true,
      false
    ),
    sensor_health_avg: 96,
    prediction_confidence: 0.93,
    shap_top_feature: 'temperature',
    recommended_response: 'Activate Ventilation Fan',
    executed_response: 'ventilation_fan',
    verification_outcome: 'SUCCESSFULLY_VERIFIED',
    final_status: 'RESOLVED',
    is_seed_demo: true,
    notes: `Seeded simulated thermal event #${idx + 1}: ventilation reduced temperature cleanly.`,
  }));

  const otherEvents: EnvironmentalEvent[] = [
    {
      id: 'evt-seed-air-1',
      device_id: 'sim_node_01',
      source: 'simulation',
      event_type: 'POOR_AIR_QUALITY',
      timestamp: '2026-12-18T11:05:00.000Z',
      telemetry_snapshot: makeSeedTelemetry('tel-seed-air-1', '2026-12-18T11:05:00.000Z', 25.4, 54, 760, 2150, true, true, false),
      sensor_health_avg: 95,
      prediction_confidence: 0.89,
      shap_top_feature: 'air_quality',
      recommended_response: 'Activate Ventilation Fan',
      executed_response: 'ventilation_fan',
      verification_outcome: 'SUCCESSFULLY_VERIFIED',
      final_status: 'RESOLVED',
      is_seed_demo: true,
      notes: 'Elevated raw MQ-135 ADC reading lowered after ventilation cycle.',
    },
    {
      id: 'evt-seed-air-2',
      device_id: 'sim_node_01',
      source: 'simulation',
      event_type: 'POOR_AIR_QUALITY',
      timestamp: '2026-12-15T09:42:00.000Z',
      telemetry_snapshot: makeSeedTelemetry('tel-seed-air-2', '2026-12-15T09:42:00.000Z', 24.8, 56, 780, 2290, false, true, false),
      sensor_health_avg: 94,
      prediction_confidence: 0.9,
      shap_top_feature: 'air_quality',
      recommended_response: 'Activate Ventilation Fan',
      executed_response: 'ventilation_fan',
      verification_outcome: 'PARTIALLY_SUCCESSFUL',
      final_status: 'RESOLVED',
      is_seed_demo: true,
      notes: 'Raw MQ-135 dropped partially within window; remained slightly elevated.',
    },
    {
      id: 'evt-seed-light-1',
      device_id: 'sim_node_01',
      source: 'simulation',
      event_type: 'LOW_LIGHT',
      timestamp: '2026-12-17T19:42:00.000Z',
      telemetry_snapshot: makeSeedTelemetry('tel-seed-light-1', '2026-12-17T19:42:00.000Z', 22.8, 49, 450, 410, true, false, false),
      sensor_health_avg: 97,
      prediction_confidence: 0.92,
      shap_top_feature: 'light_level',
      recommended_response: 'Activate Zone Lighting',
      executed_response: 'lighting',
      verification_outcome: 'SUCCESSFULLY_VERIFIED',
      final_status: 'RESOLVED',
      is_seed_demo: true,
      notes: 'LDR transitioned from dark (false) to bright (true) after relay command.',
    },
    {
      id: 'evt-seed-gas-1',
      device_id: 'sim_node_01',
      source: 'simulation',
      event_type: 'GAS_HAZARD',
      timestamp: '2026-12-16T08:15:00.000Z',
      telemetry_snapshot: makeSeedTelemetry('tel-seed-gas-1', '2026-12-16T08:15:00.000Z', 26.2, 52, 2950, 1480, false, true, false),
      sensor_health_avg: 93,
      prediction_confidence: 0.95,
      shap_top_feature: 'gas_level',
      recommended_response: 'Trigger Safety Alarm + Request Human Approval',
      executed_response: 'HUMAN_APPROVAL',
      verification_outcome: 'SUCCESSFULLY_VERIFIED',
      final_status: 'RESOLVED',
      is_seed_demo: true,
      notes: 'Raw MQ-2 ADC spike held under safety policy; operator cleared hazard manually.',
    },
  ];

  return [...tempEvents, ...otherEvents];
}

export function makeDefaultDatabase(): XiotDatabase {
  const now = new Date().toISOString();
  const sensorKeys = Object.keys(SENSOR_METADATA) as SensorKey[];
  const sensors: SensorRecord[] = [];
  for (const deviceId of ['sim_node_01', 'esp32_01']) {
    for (const key of sensorKeys) {
      const meta = SENSOR_METADATA[key];
      sensors.push({
        id: `${deviceId}:${key}`,
        device_id: deviceId,
        sensor_key: key,
        esp32_sensor: meta.esp32Sensor,
        esp32_pin: meta.esp32Pin,
        unit: meta.unit,
        is_raw_adc: meta.isRawAdc,
        calibration_note: meta.calibrationNote,
      });
    }
  }

  return {
    devices: [
      {
        id: 'sim_node_01',
        name: 'Simulated Environmental Node',
        source: 'simulation',
        esp32_board: 'Virtual ESP32 Twin',
        created_at: now,
        last_seen_at: null,
      },
      {
        id: 'esp32_01',
        name: 'ESP32 Field Unit 01',
        source: 'hardware',
        esp32_board: 'ESP32-WROOM-32 (Planned REST API)',
        created_at: now,
        last_seen_at: null,
      },
    ],
    sensors,
    telemetry_readings: [],
    sensor_health_records: [],
    environmental_events: makeSeedEvents(),
    ml_predictions: [],
    shap_explanations: [],
    historical_event_matches: [],
    response_policies: makeDefaultPolicies(),
    autonomous_decisions: [],
    actuators: makeDefaultActuators(),
    actuator_commands: [],
    response_verifications: [],
    incident_reports: [],
    notifications: [],
    system_configurations: {
      operating_mode: 'simulation',
      simulation_interval_ms: 2000,
      historical_similarity_threshold: 7,
      historical_min_similarity_score: 0.72,
      notification_cooldown_seconds: 60,
      notifications_email_enabled: true,
      notifications_sms_enabled: false,
      notifications_email_recipient: 'ops-alerts@xiot.local',
      notifications_sms_recipient: '',
      auto_execute_safe_policies: true,
      require_approval_for_gas_hazard: true,
      hardware_device_id: process.env.HARDWARE_DEVICE_ID || 'esp32_01',
      hardware_poll_interval_ms: Number(process.env.HARDWARE_POLL_INTERVAL_MS || 2500),
      stale_data_threshold_seconds: 12,
      model_version: 'rf-env-v1.0-synth',
    },
  };
}

class XiotStore {
  public db: XiotDatabase;
  private persistTimer: NodeJS.Timeout | null = null;
  private readonly persistToDisk: boolean;

  constructor(persistToDisk = true) {
    this.persistToDisk = persistToDisk;
    this.db = this.load();
  }

  private load(): XiotDatabase {
    if (!this.persistToDisk) {
      return makeDefaultDatabase();
    }
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<XiotDatabase>;
        const defaults = makeDefaultDatabase();
        return {
          ...defaults,
          ...parsed,
          system_configurations: {
            ...defaults.system_configurations,
            ...(parsed.system_configurations ?? {}),
          },
          actuators: parsed.actuators?.length ? parsed.actuators : defaults.actuators,
          response_policies: parsed.response_policies?.length ? parsed.response_policies : defaults.response_policies,
          environmental_events: parsed.environmental_events?.length
            ? parsed.environmental_events
            : defaults.environmental_events,
        };
      }
    } catch {
      // Corrupt or unreadable file falls back cleanly to fresh defaults
    }
    return makeDefaultDatabase();
  }

  public scheduleSave(): void {
    if (!this.persistToDisk) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.saveNow();
    }, 800);
  }

  public saveNow(): void {
    if (!this.persistToDisk) return;
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }
      // Cap history tables for clean disk footprint
      const trimmed: XiotDatabase = {
        ...this.db,
        telemetry_readings: this.db.telemetry_readings.slice(-160),
        sensor_health_records: this.db.sensor_health_records.slice(-140),
        ml_predictions: this.db.ml_predictions.slice(-80),
        shap_explanations: this.db.shap_explanations.slice(-60),
        historical_event_matches: this.db.historical_event_matches.slice(-120),
        autonomous_decisions: this.db.autonomous_decisions.slice(-60),
        actuator_commands: this.db.actuator_commands.slice(-80),
        response_verifications: this.db.response_verifications.slice(-60),
        incident_reports: this.db.incident_reports.slice(-50),
        notifications: this.db.notifications.slice(-80),
        environmental_events: this.db.environmental_events.slice(-120),
      };
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch {
      // Ignore write issues in read-only environments
    }
  }

  public resetRuntimeData(): void {
    const defaults = makeDefaultDatabase();
    this.db.telemetry_readings = [];
    this.db.sensor_health_records = [];
    this.db.ml_predictions = [];
    this.db.shap_explanations = [];
    this.db.autonomous_decisions = [];
    this.db.actuator_commands = [];
    this.db.response_verifications = [];
    this.db.historical_event_matches = [];
    this.db.actuators = defaults.actuators;
    this.db.environmental_events = defaults.environmental_events;
    this.scheduleSave();
  }
}

export const xiotStore = new XiotStore(true);
