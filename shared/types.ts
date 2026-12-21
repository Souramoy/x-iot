// Shared normalized schema and domain types for XIoT v1.0

export type OperatingMode = 'simulation' | 'hardware';

export type TelemetrySource = 'simulation' | 'hardware';

export type SensorKey =
  | 'temperature'
  | 'humidity'
  | 'gas_level'
  | 'air_quality'
  | 'motion'
  | 'light_level'
  | 'sound_level';

export type SensorValidityStatus = 'VALID' | 'INVALID' | 'MISSING' | 'STALE' | 'DISCONNECTED';

export type SensorFaultMode =
  | 'NORMAL'
  | 'DISCONNECTED'
  | 'STUCK'
  | 'BIASED_HIGH'
  | 'BIASED_LOW'
  | 'NOISY'
  | 'RANDOM_SPIKES'
  | 'INTERMITTENT';

export type SensorHealthStatus =
  | 'HEALTHY'
  | 'DEGRADED'
  | 'FAULTY'
  | 'DISCONNECTED'
  | 'STALE'
  | 'UNKNOWN';

export type EnvironmentalClass =
  | 'NORMAL'
  | 'GAS_HAZARD'
  | 'POOR_AIR_QUALITY'
  | 'TEMPERATURE_HAZARD'
  | 'HIGH_ACTIVITY'
  | 'LOW_LIGHT'
  | 'FIRE_SUSPECTED'
  | 'CRITICAL_ENVIRONMENT'
  | 'SENSOR_ANOMALY';

export const ALL_ENVIRONMENTAL_CLASSES: EnvironmentalClass[] = [
  'NORMAL',
  'GAS_HAZARD',
  'POOR_AIR_QUALITY',
  'TEMPERATURE_HAZARD',
  'HIGH_ACTIVITY',
  'LOW_LIGHT',
  'FIRE_SUSPECTED',
  'CRITICAL_ENVIRONMENT',
  'SENSOR_ANOMALY',
];

export const SENSOR_METADATA: Record<
  SensorKey,
  {
    label: string;
    esp32Sensor: string;
    esp32Pin: string;
    unit: string;
    isBoolean: boolean;
    isRawAdc: boolean;
    min: number;
    max: number;
    normalMin: number;
    normalMax: number;
    calibrationNote: string;
  }
> = {
  temperature: {
    label: 'Temperature',
    esp32Sensor: 'DHT11',
    esp32Pin: 'GPIO 4',
    unit: '°C',
    isBoolean: false,
    isRawAdc: false,
    min: -10,
    max: 80,
    normalMin: 18,
    normalMax: 29,
    calibrationNote: 'Celsius ambient reading from DHT11.',
  },
  humidity: {
    label: 'Humidity',
    esp32Sensor: 'DHT11',
    esp32Pin: 'GPIO 4',
    unit: '% RH',
    isBoolean: false,
    isRawAdc: false,
    min: 0,
    max: 100,
    normalMin: 35,
    normalMax: 70,
    calibrationNote: 'Relative humidity percentage from DHT11.',
  },
  gas_level: {
    label: 'Gas Sensor (MQ-2)',
    esp32Sensor: 'MQ-2',
    esp32Pin: 'GPIO 32',
    unit: 'ADC raw',
    isBoolean: false,
    isRawAdc: true,
    min: 0,
    max: 4095,
    normalMin: 200,
    normalMax: 1100,
    calibrationNote: 'Uncalibrated 12-bit ESP32 ADC count (not ppm or %LEL).',
  },
  air_quality: {
    label: 'Air Quality (MQ-135)',
    esp32Sensor: 'MQ-135',
    esp32Pin: 'GPIO 35',
    unit: 'ADC raw',
    isBoolean: false,
    isRawAdc: true,
    min: 0,
    max: 4095,
    normalMin: 200,
    normalMax: 1050,
    calibrationNote: 'Uncalibrated 12-bit ESP32 ADC count (not CO2 ppm or AQI).',
  },
  motion: {
    label: 'Motion (PIR)',
    esp32Sensor: 'PIR',
    esp32Pin: 'GPIO 5',
    unit: 'digital',
    isBoolean: true,
    isRawAdc: false,
    min: 0,
    max: 1,
    normalMin: 0,
    normalMax: 1,
    calibrationNote: 'Boolean motion detection state (true = detected).',
  },
  light_level: {
    label: 'Light (LDR)',
    esp32Sensor: 'LDR module',
    esp32Pin: 'GPIO 34',
    unit: 'digital',
    isBoolean: true,
    isRawAdc: false,
    min: 0,
    max: 1,
    normalMin: 0,
    normalMax: 1,
    calibrationNote: 'Boolean digital light state (true = bright, false = dark).',
  },
  sound_level: {
    label: 'Sound (LM393)',
    esp32Sensor: 'LM393',
    esp32Pin: 'GPIO 13',
    unit: 'digital',
    isBoolean: true,
    isRawAdc: false,
    min: 0,
    max: 1,
    normalMin: 0,
    normalMax: 1,
    calibrationNote: 'Boolean sound threshold detection state.',
  },
};

export interface EnvironmentState {
  temperature: number;
  humidity: number;
  gas_level: number;
  air_quality: number;
  motion: boolean;
  light_level: boolean;
  sound_level: boolean;
}

export interface TelemetryReading {
  id: string;
  schema_version: '1.0';
  device_id: string;
  source: TelemetrySource;
  timestamp: string;
  temperature: number | null;
  humidity: number | null;
  gas_level: number | null;
  air_quality: number | null;
  motion: boolean | null;
  light_level: boolean | null;
  sound_level: boolean | null;
  sensor_status: Record<SensorKey, SensorValidityStatus>;
  ground_truth?: EnvironmentState;
  injected_faults?: Record<SensorKey, SensorFaultMode>;
  metadata?: {
    esp32_pin_map_version?: string;
    calibration_status?: 'uncalibrated_raw_adc' | 'simulated_baseline';
    note?: string;
  };
}

export interface Esp32RawPayload {
  device_id: string;
  temperature?: number | null;
  humidity?: number | null;
  mq2?: number | null;
  mq135?: number | null;
  ldr?: boolean | null;
  pir?: boolean | null;
  sound?: boolean | null;
  timestamp?: string;
}

export interface SensorHealthRecord {
  id: string;
  device_id: string;
  sensor_key: SensorKey;
  timestamp: string;
  health_status: SensorHealthStatus;
  validity_status: SensorValidityStatus;
  reliability_score: number; // Heuristic 0..100, NOT calibrated probability
  score_is_heuristic: true;
  detected_fault: string | null;
  reported_value: number | boolean | null;
  ground_truth_value?: number | boolean | null;
  evidence: string[];
  checks: {
    freshness: 'PASS' | 'WARN' | 'FAIL';
    plausible_range: 'PASS' | 'WARN' | 'FAIL';
    rate_of_change: 'PASS' | 'WARN' | 'FAIL';
    stuck_check: 'PASS' | 'WARN' | 'FAIL';
    noise_check: 'PASS' | 'WARN' | 'FAIL';
    cross_sensor: 'PASS' | 'WARN' | 'FAIL';
  };
}

export interface ClassProbability {
  label: EnvironmentalClass;
  probability: number;
}

export interface MlPrediction {
  id: string;
  device_id: string;
  telemetry_id: string;
  model_name: string;
  model_version: string;
  timestamp: string;
  predicted_class: EnvironmentalClass;
  confidence: number;
  probabilities: ClassProbability[];
  input_features: Record<SensorKey, number>;
  unavailable_sensors: SensorKey[];
  degraded_sensors: SensorKey[];
  metrics_basis: 'synthetic_validation';
}

export interface ShapContribution {
  feature: SensorKey;
  label: string;
  value: number | boolean | null;
  raw_encoded_value: number;
  contribution: number; // Signed delta to predicted class probability
  abs_contribution: number;
  direction: 'positive' | 'negative' | 'neutral';
  sensor_health: SensorHealthStatus;
}

export interface ShapExplanation {
  id: string;
  prediction_id: string;
  telemetry_id: string;
  timestamp: string;
  target_class: EnvironmentalClass;
  base_value: number;
  predicted_probability: number;
  contributions: ShapContribution[];
  reconstructed_probability: number;
  explanation_text: string;
  causality_disclaimer: string;
  sensor_caveats: string[];
  method: 'tree_path_shap_rf';
}

export interface ModelEvaluationMetrics {
  model_name: string;
  model_version: string;
  trained_at: string;
  dataset_label: 'Synthetic Validation Dataset (NOT real-world sensor accuracy)';
  train_samples: number;
  test_samples: number;
  n_estimators: number;
  max_depth: number;
  accuracy: number;
  macro_precision: number;
  macro_recall: number;
  macro_f1: number;
  classes: EnvironmentalClass[];
  per_class: Array<{
    label: EnvironmentalClass;
    support: number;
    precision: number;
    recall: number;
    f1: number;
  }>;
  confusion_matrix: number[][];
  global_feature_importance: Array<{
    feature: SensorKey;
    label: string;
    mean_abs_importance: number;
  }>;
}

export type ActuatorKey = 'ventilation_fan' | 'lighting' | 'alarm' | 'cooling_system';

export type ActuatorFaultMode =
  | 'OPERATIONAL'
  | 'NOT_INSTALLED'
  | 'FAULTY'
  | 'UNRESPONSIVE'
  | 'COMMAND_NOT_ACKNOWLEDGED';

export interface ActuatorState {
  id: ActuatorKey;
  name: string;
  description: string;
  installed: boolean;
  operational_status: 'OPERATIONAL' | 'FAULTY' | 'NOT_INSTALLED' | 'UNRESPONSIVE';
  fault_mode: ActuatorFaultMode;
  is_active: boolean;
  is_simulated: boolean;
  response_delay_sec: number;
  last_command_at: string | null;
  last_acknowledged: boolean | null;
  last_command_id: string | null;
}

export interface ActuatorCommand {
  id: string;
  decision_id: string;
  event_id: string;
  device_id: string;
  actuator_id: ActuatorKey;
  action: 'ACTIVATE' | 'DEACTIVATE' | 'HOLD';
  requested_at: string;
  acknowledged: boolean;
  acknowledgement_note: string;
  is_simulated: boolean;
  status: 'EXECUTED' | 'FAILED_ACK' | 'BLOCKED_NOT_INSTALLED' | 'BLOCKED_FAULTY' | 'UNRESPONSIVE' | 'SIMULATION_ONLY_HOLD';
}

export type VerificationOutcome =
  | 'PENDING'
  | 'SUCCESSFULLY_VERIFIED'
  | 'PARTIALLY_SUCCESSFUL'
  | 'RESPONSE_FAILED'
  | 'VERIFICATION_INCONCLUSIVE';

export interface ResponseVerification {
  id: string;
  command_id: string;
  decision_id: string;
  event_id: string;
  actuator_id: ActuatorKey;
  started_at: string;
  completed_at: string | null;
  elapsed_seconds: number;
  expected_effect: string;
  before_readings: Record<SensorKey, number | boolean | null>;
  after_readings: Record<SensorKey, number | boolean | null> | null;
  observed_deltas: Record<string, string>;
  sensor_health_during_check: SensorHealthStatus;
  outcome: VerificationOutcome;
  failure_diagnosis: string[];
  evidence_summary: string;
  is_simulated: boolean;
}

export interface HistoricalEventMatch {
  event_id: string;
  event_type: EnvironmentalClass;
  timestamp: string;
  similarity_score: number; // 0..1
  response_used: ActuatorKey | 'NONE' | 'HUMAN_APPROVAL';
  verification_outcome: VerificationOutcome;
  sensor_reliability_avg: number;
  summary: string;
}

export interface HistoricalReuseEvaluation {
  threshold_required: number;
  similar_events_found: number;
  successful_similar_count: number;
  avg_similarity: number;
  reusable_response: ActuatorKey | 'NONE' | null;
  can_reuse: boolean;
  reason: string;
  gate_checks: Array<{
    gate: string;
    passed: boolean;
    detail: string;
  }>;
  matches: HistoricalEventMatch[];
}

export type DecisionMode =
  | 'REUSE_HISTORICAL_POLICY'
  | 'NEW_POLICY_RECOMMENDATION'
  | 'REQUEST_HUMAN_APPROVAL'
  | 'NO_ACTION_SAFETY_HOLD';

export interface DecisionAlternative {
  action_label: string;
  actuator_id: ActuatorKey | 'NONE';
  score_note: string;
  rejected_reason: string;
}

export interface SafetyCheckItem {
  rule: string;
  status: 'PASS' | 'BLOCK' | 'CAUTION';
  detail: string;
}

export interface AutonomousDecision {
  id: string;
  event_id: string;
  telemetry_id: string;
  timestamp: string;
  predicted_class: EnvironmentalClass;
  prediction_confidence: number;
  decision_mode: DecisionMode;
  selected_action_label: string;
  selected_actuator: ActuatorKey | null;
  requires_human_approval: boolean;
  approval_status: 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  explainability_method: 'structured_policy_trace';
  historical_evaluation: HistoricalReuseEvaluation;
  alternatives_considered: DecisionAlternative[];
  safety_checks: SafetyCheckItem[];
  sensor_reliability_summary: {
    average_score: number;
    faulty_sensors: SensorKey[];
    unreliable_warning: boolean;
  };
  decision_explanation: string;
  executed: boolean;
  command_id: string | null;
  policy_id: string | null;
}

export interface EnvironmentalEvent {
  id: string;
  device_id: string;
  source: TelemetrySource;
  event_type: EnvironmentalClass;
  timestamp: string;
  telemetry_snapshot: TelemetryReading;
  sensor_health_avg: number;
  prediction_confidence: number;
  shap_top_feature: SensorKey;
  recommended_response: string;
  executed_response: ActuatorKey | 'NONE' | 'HUMAN_APPROVAL';
  verification_outcome: VerificationOutcome;
  final_status: 'ACTIVE' | 'RESOLVED' | 'UNRESOLVED' | 'AWAITING_APPROVAL' | 'DIAGNOSING' | 'NORMAL';
  is_seed_demo?: boolean;
  notes: string;
}

export interface ResponsePolicy {
  id: string;
  event_class: EnvironmentalClass;
  name: string;
  target_actuator: ActuatorKey | null;
  action_mode: 'AUTO_ELIGIBLE' | 'REQUIRE_APPROVAL' | 'MONITOR_ONLY';
  safety_constraints: string[];
  description: string;
  success_count: number;
  failure_count: number;
  last_used_at: string | null;
}

export interface IncidentReport {
  id: string;
  incident_id: string;
  event_id: string;
  created_at: string;
  generator: 'gemini-helium' | 'deterministic_fallback';
  generator_note: string;
  status: 'FINAL' | 'DRAFT' | 'LLM_FALLBACK';
  event_classification: EnvironmentalClass;
  final_system_status: string;
  narrative_summary: string;
  sections: {
    incident_id: string;
    date_and_time: string;
    event_classification: string;
    environmental_readings: string;
    sensor_health: string;
    ml_prediction: string;
    shap_explanation: string;
    historical_event_comparison: string;
    selected_response: string;
    decision_explanation: string;
    actuator_command: string;
    response_verification: string;
    failure_diagnosis: string;
    final_system_status: string;
    recommended_next_steps: string;
  };
  structured_evidence: Record<string, unknown>;
}

export interface NotificationRecord {
  id: string;
  timestamp: string;
  trigger_type:
    | 'CRITICAL_ENVIRONMENT'
    | 'UNRESOLVED_INCIDENT'
    | 'VERIFICATION_FAILED'
    | 'SERIOUS_SENSOR_FAULT'
    | 'HARDWARE_DISCONNECTED'
    | 'REPEATED_HAZARD'
    | 'TEST_DISPATCH';
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  channel: 'EMAIL' | 'SMS' | 'VOICE_PLANNED';
  recipient: string;
  subject: string;
  message: string;
  delivery_status: 'SIMULATED_DISPATCH' | 'SUPPRESSED_COOLDOWN' | 'SUPPRESSED_DUPLICATE' | 'QUEUED' | 'FAILED';
  event_id: string | null;
  retry_count: number;
}

export interface HardwareStatus {
  connection_state: 'CONNECTED' | 'DISCONNECTED' | 'STALE_DATA' | 'NOT_CONFIGURED';
  configured: boolean;
  device_id: string;
  api_url_configured: boolean;
  api_key_configured: boolean;
  poll_interval_ms: number;
  last_successful_reading_at: string | null;
  seconds_since_last_reading: number | null;
  last_error: string | null;
  latest_telemetry: TelemetryReading | null;
  ingested_count: number;
}

export interface SystemConfiguration {
  operating_mode: OperatingMode;
  simulation_interval_ms: number;
  historical_similarity_threshold: number;
  historical_min_similarity_score: number;
  notification_cooldown_seconds: number;
  notifications_email_enabled: boolean;
  notifications_sms_enabled: boolean;
  notifications_email_recipient: string;
  notifications_sms_recipient: string;
  auto_execute_safe_policies: boolean;
  require_approval_for_gas_hazard: boolean;
  hardware_device_id: string;
  hardware_poll_interval_ms: number;
  stale_data_threshold_seconds: number;
  model_version: string;
}

export interface SimulationStatusSnapshot {
  running: boolean;
  tick_count: number;
  ground_truth: EnvironmentState;
  faults: Record<SensorKey, SensorFaultMode>;
  active_preset: string;
  last_tick_at: string | null;
}

export interface DashboardSnapshot {
  mode: OperatingMode;
  simulation: SimulationStatusSnapshot;
  hardware: HardwareStatus;
  latest_telemetry: TelemetryReading | null;
  telemetry_history: TelemetryReading[];
  sensor_health: SensorHealthRecord[];
  prediction: MlPrediction | null;
  explanation: ShapExplanation | null;
  decision: AutonomousDecision | null;
  actuators: ActuatorState[];
  recent_commands: ActuatorCommand[];
  verifications: ResponseVerification[];
  events: EnvironmentalEvent[];
  policies: ResponsePolicy[];
  reports: IncidentReport[];
  notifications: NotificationRecord[];
  config: SystemConfiguration;
  integrations: {
    gemini_configured: boolean;
    hardware_api_configured: boolean;
    smtp_configured: boolean;
    sms_configured: boolean;
    ingest_key_configured: boolean;
    read_key_configured: boolean;
  };
}

export type SimulationPresetId =
  | 'normal_baseline'
  | 'temperature_hazard'
  | 'gas_hazard'
  | 'poor_air_quality'
  | 'fire_suspected'
  | 'low_light'
  | 'high_activity'
  | 'critical_environment'
  | 'sensor_fault_demo';

export interface SimulationPreset {
  id: SimulationPresetId;
  name: string;
  description: string;
  environment: EnvironmentState;
  faults?: Partial<Record<SensorKey, SensorFaultMode>>;
}
