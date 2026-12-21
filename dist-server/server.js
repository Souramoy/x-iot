// server.ts
import "dotenv/config";
import express from "express";
import path2 from "path";

// server/db/store.ts
import fs from "fs";
import path from "path";

// shared/types.ts
var ALL_ENVIRONMENTAL_CLASSES = [
  "NORMAL",
  "GAS_HAZARD",
  "POOR_AIR_QUALITY",
  "TEMPERATURE_HAZARD",
  "HIGH_ACTIVITY",
  "LOW_LIGHT",
  "FIRE_SUSPECTED",
  "CRITICAL_ENVIRONMENT",
  "SENSOR_ANOMALY"
];
var SENSOR_METADATA = {
  temperature: {
    label: "Temperature",
    esp32Sensor: "DHT11",
    esp32Pin: "GPIO 4",
    unit: "\xB0C",
    isBoolean: false,
    isRawAdc: false,
    min: -10,
    max: 80,
    normalMin: 18,
    normalMax: 29,
    calibrationNote: "Celsius ambient reading from DHT11."
  },
  humidity: {
    label: "Humidity",
    esp32Sensor: "DHT11",
    esp32Pin: "GPIO 4",
    unit: "% RH",
    isBoolean: false,
    isRawAdc: false,
    min: 0,
    max: 100,
    normalMin: 35,
    normalMax: 70,
    calibrationNote: "Relative humidity percentage from DHT11."
  },
  gas_level: {
    label: "Gas Sensor (MQ-2)",
    esp32Sensor: "MQ-2",
    esp32Pin: "GPIO 32",
    unit: "ADC raw",
    isBoolean: false,
    isRawAdc: true,
    min: 0,
    max: 4095,
    normalMin: 200,
    normalMax: 1100,
    calibrationNote: "Uncalibrated 12-bit ESP32 ADC count (not ppm or %LEL)."
  },
  air_quality: {
    label: "Air Quality (MQ-135)",
    esp32Sensor: "MQ-135",
    esp32Pin: "GPIO 35",
    unit: "ADC raw",
    isBoolean: false,
    isRawAdc: true,
    min: 0,
    max: 4095,
    normalMin: 200,
    normalMax: 1050,
    calibrationNote: "Uncalibrated 12-bit ESP32 ADC count (not CO2 ppm or AQI)."
  },
  motion: {
    label: "Motion (PIR)",
    esp32Sensor: "PIR",
    esp32Pin: "GPIO 5",
    unit: "digital",
    isBoolean: true,
    isRawAdc: false,
    min: 0,
    max: 1,
    normalMin: 0,
    normalMax: 1,
    calibrationNote: "Boolean motion detection state (true = detected)."
  },
  light_level: {
    label: "Light (LDR)",
    esp32Sensor: "LDR module",
    esp32Pin: "GPIO 34",
    unit: "digital",
    isBoolean: true,
    isRawAdc: false,
    min: 0,
    max: 1,
    normalMin: 0,
    normalMax: 1,
    calibrationNote: "Boolean digital light state (true = bright, false = dark)."
  },
  sound_level: {
    label: "Sound (LM393)",
    esp32Sensor: "LM393",
    esp32Pin: "GPIO 13",
    unit: "digital",
    isBoolean: true,
    isRawAdc: false,
    min: 0,
    max: 1,
    normalMin: 0,
    normalMax: 1,
    calibrationNote: "Boolean sound threshold detection state."
  }
};

// server/db/store.ts
var DB_DIR = path.resolve(process.cwd(), "data");
var DB_FILE = path.join(DB_DIR, "xiot_db.json");
function makeDefaultActuators() {
  return [
    {
      id: "ventilation_fan",
      name: "Ventilation Fan",
      description: "Exhaust and circulation fan for thermal buildup and stale indoor air.",
      installed: true,
      operational_status: "OPERATIONAL",
      fault_mode: "OPERATIONAL",
      is_active: false,
      is_simulated: true,
      response_delay_sec: 2,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null
    },
    {
      id: "cooling_system",
      name: "Cooling System",
      description: "Active HVAC cooling unit for elevated ambient temperature.",
      installed: true,
      operational_status: "OPERATIONAL",
      fault_mode: "OPERATIONAL",
      is_active: false,
      is_simulated: true,
      response_delay_sec: 3,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null
    },
    {
      id: "lighting",
      name: "Zone Lighting",
      description: "Automated LED illumination relay triggered for dark occupied zones.",
      installed: true,
      operational_status: "OPERATIONAL",
      fault_mode: "OPERATIONAL",
      is_active: false,
      is_simulated: true,
      response_delay_sec: 1,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null
    },
    {
      id: "alarm",
      name: "Safety Alarm",
      description: "Audible/visual safety alert buzzer requiring human inspection.",
      installed: true,
      operational_status: "OPERATIONAL",
      fault_mode: "OPERATIONAL",
      is_active: false,
      is_simulated: true,
      response_delay_sec: 1,
      last_command_at: null,
      last_acknowledged: null,
      last_command_id: null
    }
  ];
}
function makeDefaultPolicies() {
  return [
    {
      id: "pol-temp-vent",
      event_class: "TEMPERATURE_HAZARD",
      name: "Thermal Ventilation Response",
      target_actuator: "ventilation_fan",
      action_mode: "AUTO_ELIGIBLE",
      safety_constraints: [
        "Temperature sensor reliability score must be >= 60.",
        "Ventilation fan must be installed and operational.",
        "Escalate to cooling system or alarm if unresolved."
      ],
      description: "Activate ventilation fan to gradually reduce elevated ambient temperature.",
      success_count: 8,
      failure_count: 0,
      last_used_at: "2026-12-19T14:20:00.000Z"
    },
    {
      id: "pol-air-vent",
      event_class: "POOR_AIR_QUALITY",
      name: "Air Exchange Ventilation",
      target_actuator: "ventilation_fan",
      action_mode: "AUTO_ELIGIBLE",
      safety_constraints: [
        "MQ-135 sensor must be valid (raw ADC count, not calibrated ppm).",
        "Do not actuate if gas hazard (MQ-2 spike) co-occurs without safety review."
      ],
      description: "Increase air circulation when raw MQ-135 readings stay elevated.",
      success_count: 4,
      failure_count: 1,
      last_used_at: "2026-12-18T11:05:00.000Z"
    },
    {
      id: "pol-low-light",
      event_class: "LOW_LIGHT",
      name: "Zone Illumination Relay",
      target_actuator: "lighting",
      action_mode: "AUTO_ELIGIBLE",
      safety_constraints: [
        "LDR sensor must report VALID dark state (false).",
        "Lighting actuator must be installed and operational."
      ],
      description: "Enable zone lighting when dark conditions coincide with active monitoring.",
      success_count: 5,
      failure_count: 0,
      last_used_at: "2026-12-17T19:42:00.000Z"
    },
    {
      id: "pol-gas-safety",
      event_class: "GAS_HAZARD",
      name: "Gas Hazard Safeguard Policy",
      target_actuator: "alarm",
      action_mode: "REQUIRE_APPROVAL",
      safety_constraints: [
        "NEVER automatically energize non-spark-rated fans on suspected combustible gas.",
        "Require human approval before physical ventilation actuation.",
        "Alert operator via alarm/notification with raw MQ-2 ADC disclaimer."
      ],
      description: "Raise safety alert and request human approval before ventilation actuation.",
      success_count: 2,
      failure_count: 0,
      last_used_at: "2026-12-16T08:15:00.000Z"
    },
    {
      id: "pol-fire-safety",
      event_class: "FIRE_SUSPECTED",
      name: "Fire Suspected Emergency Policy",
      target_actuator: "alarm",
      action_mode: "REQUIRE_APPROVAL",
      safety_constraints: [
        "Do NOT run ventilation fan automatically (may supply oxygen to flames).",
        "Activate audible safety alarm and escalate immediately to operators."
      ],
      description: "Emergency safety alarm hold requiring human fire-response verification.",
      success_count: 1,
      failure_count: 0,
      last_used_at: "2026-12-12T22:10:00.000Z"
    },
    {
      id: "pol-critical-safety",
      event_class: "CRITICAL_ENVIRONMENT",
      name: "Critical Compound Hazard Hold",
      target_actuator: "alarm",
      action_mode: "REQUIRE_APPROVAL",
      safety_constraints: [
        "Multiple hazards detected concurrently; prohibit unapproved automated mitigation.",
        "Issue critical operator escalation immediately."
      ],
      description: "Safety alarm with mandatory human confirmation for multi-hazard incidents.",
      success_count: 1,
      failure_count: 0,
      last_used_at: "2026-12-10T16:40:00.000Z"
    },
    {
      id: "pol-high-activity",
      event_class: "HIGH_ACTIVITY",
      name: "High Activity Observation Policy",
      target_actuator: null,
      action_mode: "MONITOR_ONLY",
      safety_constraints: ["Log event without actuating emergency hardware."],
      description: "Record motion and sound activity cluster for situational awareness.",
      success_count: 3,
      failure_count: 0,
      last_used_at: "2026-12-15T10:30:00.000Z"
    },
    {
      id: "pol-sensor-anomaly",
      event_class: "SENSOR_ANOMALY",
      name: "Sensor Reliability Hold",
      target_actuator: null,
      action_mode: "MONITOR_ONLY",
      safety_constraints: [
        "Do NOT trust faulty/stuck/disconnected readings for autonomous physical actuation.",
        "Alert maintenance team with sensor health evidence."
      ],
      description: "Suspend automated environmental response while sensor integrity is degraded.",
      success_count: 4,
      failure_count: 0,
      last_used_at: "2026-12-14T13:18:00.000Z"
    }
  ];
}
function makeSeedTelemetry(id, timestamp, temp, humidity, gas, aq, motion, light, sound) {
  return {
    id,
    schema_version: "1.0",
    device_id: "sim_node_01",
    source: "simulation",
    timestamp,
    temperature: temp,
    humidity,
    gas_level: gas,
    air_quality: aq,
    motion,
    light_level: light,
    sound_level: sound,
    sensor_status: {
      temperature: "VALID",
      humidity: "VALID",
      gas_level: "VALID",
      air_quality: "VALID",
      motion: "VALID",
      light_level: "VALID",
      sound_level: "VALID"
    },
    metadata: {
      calibration_status: "simulated_baseline",
      note: "Historical simulated demonstration event (seed record)."
    }
  };
}
function makeSeedEvents() {
  const tempEvents = [
    { t: 35.8, h: 44, g: 520, a: 490, d: "2026-12-19T14:20:00.000Z" },
    { t: 36.4, h: 42, g: 540, a: 510, d: "2026-12-18T15:10:00.000Z" },
    { t: 34.9, h: 46, g: 505, a: 475, d: "2026-12-17T13:55:00.000Z" },
    { t: 37.1, h: 41, g: 560, a: 525, d: "2026-12-16T16:02:00.000Z" },
    { t: 35.2, h: 45, g: 510, a: 485, d: "2026-12-15T14:40:00.000Z" },
    { t: 36.9, h: 43, g: 530, a: 505, d: "2026-12-14T15:25:00.000Z" },
    { t: 35.5, h: 47, g: 495, a: 470, d: "2026-12-13T12:18:00.000Z" },
    { t: 36.1, h: 44, g: 515, a: 495, d: "2026-12-12T14:05:00.000Z" }
  ].map((row, idx) => ({
    id: `evt-seed-temp-${idx + 1}`,
    device_id: "sim_node_01",
    source: "simulation",
    event_type: "TEMPERATURE_HAZARD",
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
    shap_top_feature: "temperature",
    recommended_response: "Activate Ventilation Fan",
    executed_response: "ventilation_fan",
    verification_outcome: "SUCCESSFULLY_VERIFIED",
    final_status: "RESOLVED",
    is_seed_demo: true,
    notes: `Seeded simulated thermal event #${idx + 1}: ventilation reduced temperature cleanly.`
  }));
  const otherEvents = [
    {
      id: "evt-seed-air-1",
      device_id: "sim_node_01",
      source: "simulation",
      event_type: "POOR_AIR_QUALITY",
      timestamp: "2026-12-18T11:05:00.000Z",
      telemetry_snapshot: makeSeedTelemetry("tel-seed-air-1", "2026-12-18T11:05:00.000Z", 25.4, 54, 760, 2150, true, true, false),
      sensor_health_avg: 95,
      prediction_confidence: 0.89,
      shap_top_feature: "air_quality",
      recommended_response: "Activate Ventilation Fan",
      executed_response: "ventilation_fan",
      verification_outcome: "SUCCESSFULLY_VERIFIED",
      final_status: "RESOLVED",
      is_seed_demo: true,
      notes: "Elevated raw MQ-135 ADC reading lowered after ventilation cycle."
    },
    {
      id: "evt-seed-air-2",
      device_id: "sim_node_01",
      source: "simulation",
      event_type: "POOR_AIR_QUALITY",
      timestamp: "2026-12-15T09:42:00.000Z",
      telemetry_snapshot: makeSeedTelemetry("tel-seed-air-2", "2026-12-15T09:42:00.000Z", 24.8, 56, 780, 2290, false, true, false),
      sensor_health_avg: 94,
      prediction_confidence: 0.9,
      shap_top_feature: "air_quality",
      recommended_response: "Activate Ventilation Fan",
      executed_response: "ventilation_fan",
      verification_outcome: "PARTIALLY_SUCCESSFUL",
      final_status: "RESOLVED",
      is_seed_demo: true,
      notes: "Raw MQ-135 dropped partially within window; remained slightly elevated."
    },
    {
      id: "evt-seed-light-1",
      device_id: "sim_node_01",
      source: "simulation",
      event_type: "LOW_LIGHT",
      timestamp: "2026-12-17T19:42:00.000Z",
      telemetry_snapshot: makeSeedTelemetry("tel-seed-light-1", "2026-12-17T19:42:00.000Z", 22.8, 49, 450, 410, true, false, false),
      sensor_health_avg: 97,
      prediction_confidence: 0.92,
      shap_top_feature: "light_level",
      recommended_response: "Activate Zone Lighting",
      executed_response: "lighting",
      verification_outcome: "SUCCESSFULLY_VERIFIED",
      final_status: "RESOLVED",
      is_seed_demo: true,
      notes: "LDR transitioned from dark (false) to bright (true) after relay command."
    },
    {
      id: "evt-seed-gas-1",
      device_id: "sim_node_01",
      source: "simulation",
      event_type: "GAS_HAZARD",
      timestamp: "2026-12-16T08:15:00.000Z",
      telemetry_snapshot: makeSeedTelemetry("tel-seed-gas-1", "2026-12-16T08:15:00.000Z", 26.2, 52, 2950, 1480, false, true, false),
      sensor_health_avg: 93,
      prediction_confidence: 0.95,
      shap_top_feature: "gas_level",
      recommended_response: "Trigger Safety Alarm + Request Human Approval",
      executed_response: "HUMAN_APPROVAL",
      verification_outcome: "SUCCESSFULLY_VERIFIED",
      final_status: "RESOLVED",
      is_seed_demo: true,
      notes: "Raw MQ-2 ADC spike held under safety policy; operator cleared hazard manually."
    }
  ];
  return [...tempEvents, ...otherEvents];
}
function makeDefaultDatabase() {
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const sensorKeys = Object.keys(SENSOR_METADATA);
  const sensors = [];
  for (const deviceId of ["sim_node_01", "esp32_01"]) {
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
        calibration_note: meta.calibrationNote
      });
    }
  }
  return {
    devices: [
      {
        id: "sim_node_01",
        name: "Simulated Environmental Node",
        source: "simulation",
        esp32_board: "Virtual ESP32 Twin",
        created_at: now,
        last_seen_at: null
      },
      {
        id: "esp32_01",
        name: "ESP32 Field Unit 01",
        source: "hardware",
        esp32_board: "ESP32-WROOM-32 (Planned REST API)",
        created_at: now,
        last_seen_at: null
      }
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
      operating_mode: "simulation",
      simulation_interval_ms: 2e3,
      historical_similarity_threshold: 7,
      historical_min_similarity_score: 0.72,
      notification_cooldown_seconds: 60,
      notifications_email_enabled: true,
      notifications_sms_enabled: false,
      notifications_email_recipient: "ops-alerts@xiot.local",
      notifications_sms_recipient: "",
      auto_execute_safe_policies: true,
      require_approval_for_gas_hazard: true,
      hardware_device_id: process.env.HARDWARE_DEVICE_ID || "esp32_01",
      hardware_poll_interval_ms: Number(process.env.HARDWARE_POLL_INTERVAL_MS || 2500),
      stale_data_threshold_seconds: 12,
      model_version: "rf-env-v1.0-synth"
    }
  };
}
var XiotStore = class {
  constructor(persistToDisk = true) {
    this.persistTimer = null;
    this.persistToDisk = persistToDisk;
    this.db = this.load();
  }
  load() {
    if (!this.persistToDisk) {
      return makeDefaultDatabase();
    }
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, "utf-8");
        const parsed = JSON.parse(raw);
        const defaults = makeDefaultDatabase();
        return {
          ...defaults,
          ...parsed,
          system_configurations: {
            ...defaults.system_configurations,
            ...parsed.system_configurations ?? {}
          },
          actuators: parsed.actuators?.length ? parsed.actuators : defaults.actuators,
          response_policies: parsed.response_policies?.length ? parsed.response_policies : defaults.response_policies,
          environmental_events: parsed.environmental_events?.length ? parsed.environmental_events : defaults.environmental_events
        };
      }
    } catch {
    }
    return makeDefaultDatabase();
  }
  scheduleSave() {
    if (!this.persistToDisk) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.saveNow();
    }, 800);
  }
  saveNow() {
    if (!this.persistToDisk) return;
    try {
      if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true });
      }
      const trimmed = {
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
        environmental_events: this.db.environmental_events.slice(-120)
      };
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), "utf-8");
      fs.renameSync(tmp, DB_FILE);
    } catch {
    }
  }
  resetRuntimeData() {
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
};
var xiotStore = new XiotStore(true);

// server/services/pipelineService.ts
import crypto10 from "crypto";

// server/adapters/hardwareAdapter.ts
import crypto from "crypto";
function normalizeEsp32Payload(raw) {
  const errors = [];
  if (!raw || typeof raw !== "object") {
    return { valid: false, errors: ["Payload must be a JSON object."], normalized: null };
  }
  const p = raw;
  if (!p.device_id || typeof p.device_id !== "string" || p.device_id.trim().length === 0) {
    errors.push("Missing or invalid string device_id.");
  }
  if (errors.length > 0) {
    return { valid: false, errors, normalized: null };
  }
  const sensor_status = {
    temperature: "MISSING",
    humidity: "MISSING",
    gas_level: "MISSING",
    air_quality: "MISSING",
    motion: "MISSING",
    light_level: "MISSING",
    sound_level: "MISSING"
  };
  let temperature = null;
  if (p.temperature === null || p.temperature === void 0) {
    sensor_status.temperature = "MISSING";
  } else if (typeof p.temperature === "number" && Number.isFinite(p.temperature)) {
    if (p.temperature >= -20 && p.temperature <= 80) {
      temperature = Number(p.temperature.toFixed(1));
      sensor_status.temperature = "VALID";
    } else {
      temperature = p.temperature;
      sensor_status.temperature = "INVALID";
      errors.push(`DHT11 temperature out of plausible range: ${p.temperature}`);
    }
  } else {
    sensor_status.temperature = "INVALID";
    errors.push("temperature must be a finite number or null.");
  }
  let humidity = null;
  if (p.humidity === null || p.humidity === void 0) {
    sensor_status.humidity = "MISSING";
  } else if (typeof p.humidity === "number" && Number.isFinite(p.humidity)) {
    if (p.humidity >= 0 && p.humidity <= 100) {
      humidity = Number(p.humidity.toFixed(1));
      sensor_status.humidity = "VALID";
    } else {
      humidity = p.humidity;
      sensor_status.humidity = "INVALID";
      errors.push(`DHT11 humidity out of plausible range: ${p.humidity}`);
    }
  } else {
    sensor_status.humidity = "INVALID";
    errors.push("humidity must be a finite number or null.");
  }
  let gas_level = null;
  if (p.mq2 === null || p.mq2 === void 0) {
    sensor_status.gas_level = "MISSING";
  } else if (typeof p.mq2 === "number" && Number.isFinite(p.mq2)) {
    if (p.mq2 >= 0 && p.mq2 <= 4095) {
      gas_level = Math.round(p.mq2);
      sensor_status.gas_level = "VALID";
    } else {
      gas_level = p.mq2;
      sensor_status.gas_level = "INVALID";
      errors.push(`MQ-2 raw ADC count out of 12-bit bounds (0..4095): ${p.mq2}`);
    }
  } else {
    sensor_status.gas_level = "INVALID";
    errors.push("mq2 must be a finite raw ADC number or null.");
  }
  let air_quality = null;
  if (p.mq135 === null || p.mq135 === void 0) {
    sensor_status.air_quality = "MISSING";
  } else if (typeof p.mq135 === "number" && Number.isFinite(p.mq135)) {
    if (p.mq135 >= 0 && p.mq135 <= 4095) {
      air_quality = Math.round(p.mq135);
      sensor_status.air_quality = "VALID";
    } else {
      air_quality = p.mq135;
      sensor_status.air_quality = "INVALID";
      errors.push(`MQ-135 raw ADC count out of 12-bit bounds (0..4095): ${p.mq135}`);
    }
  } else {
    sensor_status.air_quality = "INVALID";
    errors.push("mq135 must be a finite raw ADC number or null.");
  }
  const parseBool = (val, key) => {
    if (val === null || val === void 0) {
      sensor_status[key] = "MISSING";
      return null;
    }
    if (typeof val === "boolean") {
      sensor_status[key] = "VALID";
      return val;
    }
    sensor_status[key] = "INVALID";
    errors.push(`${key} must be a boolean or null.`);
    return null;
  };
  const motion = parseBool(p.pir, "motion");
  const light_level = parseBool(p.ldr, "light_level");
  const sound_level = parseBool(p.sound, "sound_level");
  const timestamp = typeof p.timestamp === "string" && !Number.isNaN(Date.parse(p.timestamp)) ? new Date(p.timestamp).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
  return {
    valid: true,
    errors,
    normalized: {
      id: `tel-hw-${crypto.randomBytes(5).toString("hex")}`,
      schema_version: "1.0",
      device_id: p.device_id.trim(),
      source: "hardware",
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
        esp32_pin_map_version: "1.0",
        calibration_status: "uncalibrated_raw_adc",
        note: "MQ-2 and MQ-135 represent raw 12-bit ADC readings, not calibrated ppm."
      }
    }
  };
}
var HardwareDataAdapter = class {
  constructor() {
    this.lastSuccessfulAt = null;
    this.lastError = null;
    this.latestTelemetry = null;
    this.history = [];
    this.ingestedCount = 0;
  }
  getConfig() {
    return {
      apiUrl: (process.env.HARDWARE_API_URL || "").trim(),
      apiKey: (process.env.HARDWARE_API_KEY || "").trim(),
      deviceId: (process.env.HARDWARE_DEVICE_ID || "esp32_01").trim(),
      pollIntervalMs: Number(process.env.HARDWARE_POLL_INTERVAL_MS || 2500)
    };
  }
  ingestPush(raw) {
    const result = normalizeEsp32Payload(raw);
    if (!result.valid || !result.normalized) {
      this.lastError = result.errors.join(" ");
      return result;
    }
    this.recordReading(result.normalized);
    return result;
  }
  recordReading(reading) {
    this.latestTelemetry = reading;
    this.lastSuccessfulAt = reading.timestamp;
    this.lastError = null;
    this.ingestedCount += 1;
    this.history.push(reading);
    if (this.history.length > 100) {
      this.history = this.history.slice(-100);
    }
  }
  async pollExternalApi() {
    const cfg = this.getConfig();
    if (!cfg.apiUrl) {
      return {
        reading: null,
        error: "External HARDWARE_API_URL is not configured. Waiting for ESP32 REST push or external API configuration."
      };
    }
    try {
      const target = new URL("/api/telemetry/latest", cfg.apiUrl);
      target.searchParams.set("device_id", cfg.deviceId);
      const headers = { Accept: "application/json" };
      if (cfg.apiKey) {
        headers["x-api-key"] = cfg.apiKey;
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
        this.lastError = normalized.errors.join(" ");
        return { reading: null, error: this.lastError };
      }
      this.recordReading(normalized.normalized);
      return { reading: normalized.normalized, error: null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to reach hardware REST API.";
      this.lastError = msg;
      return { reading: null, error: msg };
    }
  }
  getLatest(deviceId) {
    if (!this.latestTelemetry) return null;
    if (deviceId && this.latestTelemetry.device_id !== deviceId) {
      return this.history.filter((r) => r.device_id === deviceId).at(-1) ?? null;
    }
    return this.latestTelemetry;
  }
  getHistory(deviceId, limit = 50) {
    const filtered = deviceId ? this.history.filter((r) => r.device_id === deviceId) : this.history;
    return filtered.slice(-Math.max(1, Math.min(200, limit)));
  }
  getStatus(staleThresholdSeconds = 12, nowMs = Date.now()) {
    const cfg = this.getConfig();
    const configured = Boolean(cfg.apiUrl);
    let secondsSinceLast = null;
    if (this.lastSuccessfulAt) {
      secondsSinceLast = Math.max(0, Math.round((nowMs - Date.parse(this.lastSuccessfulAt)) / 1e3));
    }
    let connection_state = "DISCONNECTED";
    if (!this.lastSuccessfulAt) {
      connection_state = configured ? "DISCONNECTED" : "DISCONNECTED";
    } else if (secondsSinceLast !== null && secondsSinceLast > staleThresholdSeconds) {
      connection_state = "STALE_DATA";
    } else {
      connection_state = "CONNECTED";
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
      last_error: this.lastError ?? (!configured && !this.lastSuccessfulAt ? "Hardware REST API URL not configured and no ESP32 telemetry received yet." : null),
      latest_telemetry: this.latestTelemetry,
      ingested_count: this.ingestedCount
    };
  }
};

// server/adapters/simulationAdapter.ts
import crypto2 from "crypto";
var DEFAULT_NORMAL_ENVIRONMENT = {
  temperature: 23.5,
  humidity: 50,
  gas_level: 480,
  air_quality: 420,
  motion: false,
  light_level: true,
  sound_level: false
};
var DEFAULT_FAULTS = {
  temperature: "NORMAL",
  humidity: "NORMAL",
  gas_level: "NORMAL",
  air_quality: "NORMAL",
  motion: "NORMAL",
  light_level: "NORMAL",
  sound_level: "NORMAL"
};
var SIMULATION_PRESETS = [
  {
    id: "normal_baseline",
    name: "Normal Baseline",
    description: "Calm indoor ambient values with all sensors nominal.",
    environment: { ...DEFAULT_NORMAL_ENVIRONMENT },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "temperature_hazard",
    name: "Temperature Hazard",
    description: "Elevated thermal load (~36.2\xB0C) suitable for ventilation fan mitigation and historical reuse demo.",
    environment: {
      temperature: 36.2,
      humidity: 43,
      gas_level: 520,
      air_quality: 495,
      motion: true,
      light_level: true,
      sound_level: false
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "gas_hazard",
    name: "Gas Hazard (MQ-2)",
    description: "Sharp spike in raw MQ-2 ADC count requiring safety hold and human approval.",
    environment: {
      temperature: 26.5,
      humidity: 51,
      gas_level: 3050,
      air_quality: 1420,
      motion: false,
      light_level: true,
      sound_level: false
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "poor_air_quality",
    name: "Poor Air Quality",
    description: "Elevated raw MQ-135 ADC reading with normal temperature and safe MQ-2 baseline.",
    environment: {
      temperature: 25.4,
      humidity: 58,
      gas_level: 780,
      air_quality: 2450,
      motion: true,
      light_level: true,
      sound_level: false
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "fire_suspected",
    name: "Fire Suspected",
    description: "Concurrent high temperature, high raw MQ-2/MQ-135, and low humidity.",
    environment: {
      temperature: 56,
      humidity: 22,
      gas_level: 3350,
      air_quality: 3100,
      motion: true,
      light_level: true,
      sound_level: true
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "low_light",
    name: "Low Light Occupancy",
    description: "Digital LDR reports dark (false) while ambient conditions remain normal.",
    environment: {
      temperature: 22.8,
      humidity: 49,
      gas_level: 440,
      air_quality: 400,
      motion: true,
      light_level: false,
      sound_level: false
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "high_activity",
    name: "High Activity",
    description: "Concurrent PIR motion and LM393 sound detection in an otherwise nominal room.",
    environment: {
      temperature: 24.4,
      humidity: 52,
      gas_level: 500,
      air_quality: 470,
      motion: true,
      light_level: true,
      sound_level: true
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "critical_environment",
    name: "Critical Environment",
    description: "Compounded temperature, humidity, gas, and air-quality hazard exceeding safe bounds.",
    environment: {
      temperature: 47.5,
      humidity: 86,
      gas_level: 3750,
      air_quality: 3600,
      motion: true,
      light_level: false,
      sound_level: true
    },
    faults: { ...DEFAULT_FAULTS }
  },
  {
    id: "sensor_fault_demo",
    name: "Sensor Fault Demo",
    description: "Normal ground truth (24\xB0C) while temperature sensor is biased +18\xB0C to expose divergence.",
    environment: {
      temperature: 24,
      humidity: 50,
      gas_level: 470,
      air_quality: 410,
      motion: false,
      light_level: true,
      sound_level: false
    },
    faults: {
      ...DEFAULT_FAULTS,
      temperature: "BIASED_HIGH"
    }
  }
];
var SimulationDataAdapter = class {
  constructor() {
    this.running = true;
    this.tickCount = 0;
    this.groundTruth = { ...DEFAULT_NORMAL_ENVIRONMENT };
    this.faults = { ...DEFAULT_FAULTS };
    this.stuckValues = {};
    this.activePreset = "normal_baseline";
    this.lastTickAt = null;
    this.rngSeed = 1337;
  }
  nextNoise() {
    this.rngSeed = this.rngSeed * 1664525 + 1013904223 >>> 0;
    return this.rngSeed / 4294967295;
  }
  signedJitter(amplitude) {
    return (this.nextNoise() * 2 - 1) * amplitude;
  }
  start() {
    this.running = true;
  }
  pause() {
    this.running = false;
  }
  isRunning() {
    return this.running;
  }
  resetAll() {
    this.tickCount = 0;
    this.groundTruth = { ...DEFAULT_NORMAL_ENVIRONMENT };
    this.faults = { ...DEFAULT_FAULTS };
    this.stuckValues = {};
    this.activePreset = "normal_baseline";
  }
  resetEnvironment() {
    this.groundTruth = { ...DEFAULT_NORMAL_ENVIRONMENT };
    this.activePreset = "normal_baseline";
  }
  updateEnvironment(partial) {
    if (typeof partial.temperature === "number" && Number.isFinite(partial.temperature)) {
      this.groundTruth.temperature = Math.min(80, Math.max(-10, Number(partial.temperature.toFixed(1))));
    }
    if (typeof partial.humidity === "number" && Number.isFinite(partial.humidity)) {
      this.groundTruth.humidity = Math.min(100, Math.max(0, Number(partial.humidity.toFixed(1))));
    }
    if (typeof partial.gas_level === "number" && Number.isFinite(partial.gas_level)) {
      this.groundTruth.gas_level = Math.round(Math.min(4095, Math.max(0, partial.gas_level)));
    }
    if (typeof partial.air_quality === "number" && Number.isFinite(partial.air_quality)) {
      this.groundTruth.air_quality = Math.round(Math.min(4095, Math.max(0, partial.air_quality)));
    }
    if (typeof partial.motion === "boolean") {
      this.groundTruth.motion = partial.motion;
    }
    if (typeof partial.light_level === "boolean") {
      this.groundTruth.light_level = partial.light_level;
    }
    if (typeof partial.sound_level === "boolean") {
      this.groundTruth.sound_level = partial.sound_level;
    }
    this.activePreset = "custom";
    return { ...this.groundTruth };
  }
  setSensorFault(sensor, mode) {
    this.faults[sensor] = mode;
    if (mode === "STUCK") {
      this.stuckValues[sensor] = this.groundTruth[sensor];
    } else {
      delete this.stuckValues[sensor];
    }
  }
  applyPreset(presetId) {
    const preset = SIMULATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return null;
    this.groundTruth = { ...preset.environment };
    this.faults = { ...DEFAULT_FAULTS, ...preset.faults ?? {} };
    this.stuckValues = {};
    this.activePreset = preset.id;
    return preset;
  }
  applyActuatorPhysics(actuators) {
    const fan = actuators.find((a) => a.id === "ventilation_fan");
    const cooling = actuators.find((a) => a.id === "cooling_system");
    const lighting = actuators.find((a) => a.id === "lighting");
    if (fan && fan.is_active && fan.installed && fan.operational_status === "OPERATIONAL") {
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
    if (cooling && cooling.is_active && cooling.installed && cooling.operational_status === "OPERATIONAL") {
      if (this.groundTruth.temperature > 22) {
        this.groundTruth.temperature = Number(Math.max(22, this.groundTruth.temperature - 0.95).toFixed(1));
      }
    }
    if (lighting && lighting.is_active && lighting.installed && lighting.operational_status === "OPERATIONAL") {
      this.groundTruth.light_level = true;
    }
  }
  applyFaultNumeric(key, truth, jitterAmp, biasDelta, noiseAmp, spikeDelta, minVal, maxVal, roundInt) {
    const mode = this.faults[key];
    const fmt = (v) => roundInt ? Math.round(Math.min(maxVal, Math.max(minVal, v))) : Number(Math.min(maxVal, Math.max(minVal, v)).toFixed(1));
    if (mode === "DISCONNECTED") {
      return { value: null, status: "DISCONNECTED" };
    }
    if (mode === "INTERMITTENT") {
      if (this.tickCount % 2 === 0) {
        return { value: null, status: "MISSING" };
      }
      return { value: fmt(truth + this.signedJitter(jitterAmp)), status: "VALID" };
    }
    if (mode === "STUCK") {
      if (typeof this.stuckValues[key] !== "number") {
        this.stuckValues[key] = truth;
      }
      return { value: fmt(this.stuckValues[key]), status: "VALID" };
    }
    if (mode === "BIASED_HIGH") {
      return { value: fmt(truth + biasDelta + this.signedJitter(jitterAmp)), status: "VALID" };
    }
    if (mode === "BIASED_LOW") {
      return { value: fmt(truth - biasDelta + this.signedJitter(jitterAmp)), status: "VALID" };
    }
    if (mode === "NOISY") {
      return { value: fmt(truth + this.signedJitter(noiseAmp)), status: "VALID" };
    }
    if (mode === "RANDOM_SPIKES") {
      const spike = this.nextNoise() > 0.52 ? spikeDelta * (this.nextNoise() > 0.35 ? 1 : -1) : 0;
      return { value: fmt(truth + spike + this.signedJitter(jitterAmp)), status: "VALID" };
    }
    return { value: fmt(truth + this.signedJitter(jitterAmp)), status: "VALID" };
  }
  applyFaultBoolean(key, truth) {
    const mode = this.faults[key];
    if (mode === "DISCONNECTED") {
      return { value: null, status: "DISCONNECTED" };
    }
    if (mode === "INTERMITTENT" && this.tickCount % 2 === 0) {
      return { value: null, status: "MISSING" };
    }
    if (mode === "STUCK") {
      if (typeof this.stuckValues[key] !== "boolean") {
        this.stuckValues[key] = truth;
      }
      return { value: this.stuckValues[key], status: "VALID" };
    }
    if (mode === "BIASED_HIGH") {
      return { value: true, status: "VALID" };
    }
    if (mode === "BIASED_LOW") {
      return { value: false, status: "VALID" };
    }
    if (mode === "NOISY" || mode === "RANDOM_SPIKES") {
      const flip = this.nextNoise() > 0.45;
      return { value: flip ? !truth : truth, status: "VALID" };
    }
    return { value: truth, status: "VALID" };
  }
  generateReading(actuators) {
    this.tickCount += 1;
    if (actuators) {
      this.applyActuatorPhysics(actuators);
    }
    const truth = { ...this.groundTruth };
    const t = this.applyFaultNumeric("temperature", truth.temperature, 0.15, 18, 9.5, 24, -10, 80, false);
    const h = this.applyFaultNumeric("humidity", truth.humidity, 0.4, 28, 18, 32, 0, 100, false);
    const g = this.applyFaultNumeric("gas_level", truth.gas_level, 14, 1650, 720, 1950, 0, 4095, true);
    const aq = this.applyFaultNumeric("air_quality", truth.air_quality, 12, 1600, 680, 1800, 0, 4095, true);
    const m = this.applyFaultBoolean("motion", truth.motion);
    const l = this.applyFaultBoolean("light_level", truth.light_level);
    const s = this.applyFaultBoolean("sound_level", truth.sound_level);
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    this.lastTickAt = timestamp;
    return {
      id: `tel-sim-${crypto2.randomBytes(5).toString("hex")}`,
      schema_version: "1.0",
      device_id: "sim_node_01",
      source: "simulation",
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
        sound_level: s.status
      },
      ground_truth: truth,
      injected_faults: { ...this.faults },
      metadata: {
        calibration_status: "simulated_baseline",
        esp32_pin_map_version: "1.0"
      }
    };
  }
  getStatus() {
    return {
      running: this.running,
      tick_count: this.tickCount,
      ground_truth: { ...this.groundTruth },
      faults: { ...this.faults },
      active_preset: this.activePreset,
      last_tick_at: this.lastTickAt
    };
  }
};

// server/intelligence/decisionEngine.ts
import crypto3 from "crypto";
function evaluateAutonomousDecision(params) {
  const {
    eventId,
    telemetryId,
    prediction,
    healthRecords,
    historical,
    actuators,
    policies,
    requireApprovalForGasHazard
  } = params;
  const avgReliability = healthRecords.length > 0 ? Math.round(healthRecords.reduce((s, r) => s + r.reliability_score, 0) / healthRecords.length) : 0;
  const faultySensors = healthRecords.filter((r) => r.health_status === "FAULTY" || r.health_status === "DISCONNECTED" || r.health_status === "STALE").map((r) => r.sensor_key);
  const unreliableWarning = faultySensors.length > 0 || avgReliability < 75;
  const actuatorMap = new Map(actuators.map((a) => [a.id, a]));
  const policy = policies.find((p) => p.event_class === prediction.predicted_class) ?? null;
  const safetyChecks = [
    {
      rule: "Sensor Trust Gate",
      status: unreliableWarning ? "BLOCK" : "PASS",
      detail: unreliableWarning ? `Unreliable sensor(s) detected: ${faultySensors.join(", ") || `avg reliability ${avgReliability}/100`}. Do not actuate blindly.` : `All sensor channels passed minimum reliability check (avg ${avgReliability}/100).`
    },
    {
      rule: "Deterministic Safety Override",
      status: prediction.predicted_class === "FIRE_SUSPECTED" || prediction.predicted_class === "CRITICAL_ENVIRONMENT" ? "BLOCK" : prediction.predicted_class === "GAS_HAZARD" && requireApprovalForGasHazard ? "CAUTION" : "PASS",
      detail: prediction.predicted_class === "FIRE_SUSPECTED" ? "Automated ventilation prohibited for suspected fire (airflow can intensify combustion)." : prediction.predicted_class === "GAS_HAZARD" ? "Gas hazard (raw MQ-2 ADC spike): non-spark-rated fan must NOT auto-start without human clearance." : prediction.predicted_class === "CRITICAL_ENVIRONMENT" ? "Compounded hazards require immediate operator supervision before mitigation." : "No deterministic safety block active for this environmental class."
    },
    {
      rule: "LLM Isolation Guarantee",
      status: "PASS",
      detail: "Action selection is strictly deterministic/policy-driven; LLM never controls actuators directly."
    }
  ];
  const alternatives = [];
  let decisionMode = "NO_ACTION_SAFETY_HOLD";
  let selectedActuator = null;
  let selectedActionLabel = "No Automated Action";
  let requiresHumanApproval = false;
  let approvalStatus = "NOT_REQUIRED";
  let explanation = "";
  const checkActuatorAvail = (id) => {
    const act = actuatorMap.get(id);
    if (!act) return { ok: false, note: `${id} is not configured.` };
    if (!act.installed) return { ok: false, note: `${act.name} is NOT INSTALLED.` };
    if (act.operational_status !== "OPERATIONAL") {
      return { ok: false, note: `${act.name} status is ${act.operational_status}.` };
    }
    return { ok: true, note: `${act.name} is installed and operational.` };
  };
  if (prediction.predicted_class === "NORMAL") {
    decisionMode = "NO_ACTION_SAFETY_HOLD";
    selectedActuator = null;
    selectedActionLabel = "Continue Monitoring (Nominal)";
    explanation = "Environment is classified NORMAL with no active hazard requiring actuation.";
    alternatives.push({
      action_label: "Activate Ventilation Fan",
      actuator_id: "ventilation_fan",
      score_note: "Unnecessary energy draw",
      rejected_reason: "All telemetry remains within normal baseline limits."
    });
  } else if (prediction.predicted_class === "SENSOR_ANOMALY" || unreliableWarning && prediction.predicted_class !== "FIRE_SUSPECTED" && prediction.predicted_class !== "CRITICAL_ENVIRONMENT") {
    decisionMode = "NO_ACTION_SAFETY_HOLD";
    selectedActuator = null;
    selectedActionLabel = "Hold Actuation \u2014 Inspect Sensor Integrity";
    requiresHumanApproval = true;
    approvalStatus = "PENDING";
    explanation = `Automated response suspended because sensor reliability is compromised (${faultySensors.join(", ") || `avg ${avgReliability}/100`}). Verify physical sensors before trusting environmental classification.`;
    alternatives.push({
      action_label: "Auto-Mitigate via Ventilation Fan",
      actuator_id: "ventilation_fan",
      score_note: "Unsafe on untrusted telemetry",
      rejected_reason: "Triggered readings may reflect sensor fault rather than actual environment."
    });
    alternatives.push({
      action_label: "Trigger Safety Alarm",
      actuator_id: "alarm",
      score_note: "Maintenance alert alternative",
      rejected_reason: "Held pending human confirmation to avoid false hazard evacuation."
    });
  } else if (prediction.predicted_class === "FIRE_SUSPECTED" || prediction.predicted_class === "CRITICAL_ENVIRONMENT" || prediction.predicted_class === "GAS_HAZARD" && requireApprovalForGasHazard) {
    decisionMode = "REQUEST_HUMAN_APPROVAL";
    selectedActuator = "alarm";
    selectedActionLabel = "Activate Safety Alarm & Request Human Approval";
    requiresHumanApproval = true;
    approvalStatus = "PENDING";
    const fanCheck = checkActuatorAvail("ventilation_fan");
    safetyChecks.push({
      rule: "Alarm Availability Check",
      status: checkActuatorAvail("alarm").ok ? "PASS" : "CAUTION",
      detail: checkActuatorAvail("alarm").note
    });
    explanation = `High-risk ${prediction.predicted_class} detected (${(prediction.confidence * 100).toFixed(1)}% confidence). Safety policy mandates human approval before any ventilation or cooling actuation; safety alarm recommended immediately.`;
    alternatives.push({
      action_label: "Auto-Start Ventilation Fan",
      actuator_id: "ventilation_fan",
      score_note: fanCheck.ok ? "Hardware available but unsafe" : fanCheck.note,
      rejected_reason: prediction.predicted_class === "FIRE_SUSPECTED" ? "Blocked: airflow can escalate suspected fire." : "Blocked: non-spark-rated ventilation cannot be assumed safe for raw MQ-2 gas spikes."
    });
    alternatives.push({
      action_label: "Activate Cooling System",
      actuator_id: "cooling_system",
      score_note: "Insufficient for combustion/gas",
      rejected_reason: "Cooling alone does not mitigate gas or fire hazards safely."
    });
  } else if (historical.can_reuse && historical.reusable_response && historical.reusable_response !== "NONE") {
    const reuseTarget = historical.reusable_response;
    const avail = checkActuatorAvail(reuseTarget);
    safetyChecks.push({
      rule: "Target Actuator Readiness",
      status: avail.ok ? "PASS" : "CAUTION",
      detail: avail.note
    });
    if (avail.ok) {
      decisionMode = "REUSE_HISTORICAL_POLICY";
      selectedActuator = reuseTarget;
      selectedActionLabel = `Reuse Proven Policy: Activate ${actuatorMap.get(reuseTarget)?.name ?? reuseTarget}`;
      explanation = `Historical Event Intelligence found ${historical.similar_events_found} similar ${prediction.predicted_class} events (threshold ${historical.threshold_required}, mean similarity ${(historical.avg_similarity * 100).toFixed(1)}%) with ${historical.successful_similar_count} verified successes. Reusing ${reuseTarget}.`;
    } else {
      decisionMode = "NEW_POLICY_RECOMMENDATION";
      selectedActuator = reuseTarget === "ventilation_fan" && checkActuatorAvail("cooling_system").ok ? "cooling_system" : reuseTarget;
      selectedActionLabel = `Attempt ${actuatorMap.get(selectedActuator)?.name ?? selectedActuator} (Fallback Checked)`;
      explanation = `Historical policy favored ${reuseTarget}, but ${avail.note} Evaluated fallback readiness and preserved explicit fault transparency.`;
    }
    alternatives.push({
      action_label: "Activate Safety Alarm",
      actuator_id: "alarm",
      score_note: "Higher disruption",
      rejected_reason: "Proven mitigation actuator preferred before alarm escalation."
    });
    if (reuseTarget !== "cooling_system") {
      alternatives.push({
        action_label: "Activate Cooling System",
        actuator_id: "cooling_system",
        score_note: "Higher energy load",
        rejected_reason: "Historical verified outcomes favored ventilation fan first."
      });
    }
  } else {
    const target = policy?.target_actuator ?? null;
    if (target) {
      const avail = checkActuatorAvail(target);
      safetyChecks.push({
        rule: "Target Actuator Readiness",
        status: avail.ok ? "PASS" : "CAUTION",
        detail: avail.note
      });
      decisionMode = "NEW_POLICY_RECOMMENDATION";
      selectedActuator = target;
      selectedActionLabel = `Activate ${actuatorMap.get(target)?.name ?? target}`;
      explanation = `Insufficient validated history for automatic reuse (${historical.reason}). Policy "${policy?.name}" recommends ${selectedActionLabel}.`;
      alternatives.push({
        action_label: "Hold Without Action",
        actuator_id: "NONE",
        score_note: "Leaves hazard unresolved",
        rejected_reason: `Active ${prediction.predicted_class} warrants corrective or alerting action.`
      });
      if (target !== "alarm") {
        alternatives.push({
          action_label: "Trigger Safety Alarm Only",
          actuator_id: "alarm",
          score_note: "Alert-only fallback",
          rejected_reason: "Direct mitigation actuator is preferred when safety gates pass."
        });
      }
    } else {
      decisionMode = "NO_ACTION_SAFETY_HOLD";
      selectedActuator = null;
      selectedActionLabel = "Observe & Log Event";
      explanation = `Policy "${policy?.name ?? "Default Observation"}" classifies ${prediction.predicted_class} as monitor-only with no automated actuation required.`;
    }
  }
  return {
    id: `dec-${crypto3.randomBytes(5).toString("hex")}`,
    event_id: eventId,
    telemetry_id: telemetryId,
    timestamp: (/* @__PURE__ */ new Date()).toISOString(),
    predicted_class: prediction.predicted_class,
    prediction_confidence: prediction.confidence,
    decision_mode: decisionMode,
    selected_action_label: selectedActionLabel,
    selected_actuator: selectedActuator,
    requires_human_approval: requiresHumanApproval,
    approval_status: approvalStatus,
    explainability_method: "structured_policy_trace",
    historical_evaluation: historical,
    alternatives_considered: alternatives,
    safety_checks: safetyChecks,
    sensor_reliability_summary: {
      average_score: avgReliability,
      faulty_sensors: faultySensors,
      unreliable_warning: unreliableWarning
    },
    decision_explanation: explanation,
    executed: false,
    command_id: null,
    policy_id: policy?.id ?? null
  };
}

// server/intelligence/historicalIntelligence.ts
function normalizeVector(reading) {
  const t = ((reading.temperature ?? 23.5) + 10) / 90;
  const h = (reading.humidity ?? 50) / 100;
  const g = (reading.gas_level ?? 480) / 4095;
  const a = (reading.air_quality ?? 420) / 4095;
  const m = reading.motion ? 1 : 0;
  const l = reading.light_level ? 1 : 0;
  const s = reading.sound_level ? 1 : 0;
  return [t, h, g, a, m, l, s];
}
function computeFeatureSimilarity(a, b) {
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
function evaluateHistoricalReuse(currentReading, predictedClass, healthRecords, historicalEvents, config) {
  const minSim = config.minSimilarityScore;
  const avgReliability = healthRecords.length > 0 ? Math.round(healthRecords.reduce((s, r) => s + r.reliability_score, 0) / healthRecords.length) : 0;
  const hasFaultySensor = healthRecords.some(
    (r) => r.health_status === "FAULTY" || r.health_status === "DISCONNECTED"
  );
  const matches = historicalEvents.filter((evt) => evt.event_type !== "NORMAL").map((evt) => {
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
      summary: evt.notes
    };
  }).filter((m) => m.similarity_score >= minSim && m.event_type === predictedClass).sort((a, b) => b.similarity_score - a.similarity_score);
  const successfulMatches = matches.filter(
    (m) => m.verification_outcome === "SUCCESSFULLY_VERIFIED" && m.response_used !== "NONE" && m.response_used !== "HUMAN_APPROVAL"
  );
  const avgSimilarity = matches.length > 0 ? Number((matches.reduce((s, m) => s + m.similarity_score, 0) / matches.length).toFixed(4)) : 0;
  const counts = /* @__PURE__ */ new Map();
  for (const m of successfulMatches) {
    counts.set(m.response_used, (counts.get(m.response_used) ?? 0) + 1);
  }
  let topResponse = null;
  let topCount = 0;
  for (const [resp, c] of counts.entries()) {
    if (c > topCount) {
      topCount = c;
      topResponse = resp;
    }
  }
  const safetyPermitsAutoReuse = !(predictedClass === "FIRE_SUSPECTED" || predictedClass === "CRITICAL_ENVIRONMENT" || predictedClass === "SENSOR_ANOMALY" || predictedClass === "GAS_HAZARD" && config.requireApprovalForGasHazard);
  const gateChecks = [
    {
      gate: "Minimum Similar Event Count",
      passed: matches.length >= config.thresholdRequired,
      detail: `${matches.length} found vs configurable threshold of ${config.thresholdRequired}.`
    },
    {
      gate: "Average Feature Similarity",
      passed: matches.length > 0 && avgSimilarity >= minSim,
      detail: matches.length > 0 ? `Mean similarity ${(avgSimilarity * 100).toFixed(1)}% (min ${(minSim * 100).toFixed(0)}%).` : "No matching events above similarity floor."
    },
    {
      gate: "Prior Verification Success",
      passed: successfulMatches.length >= Math.min(config.thresholdRequired, Math.max(1, config.thresholdRequired - 1)),
      detail: `${successfulMatches.length} of ${matches.length} similar events had SUCCESSFULLY_VERIFIED actuator outcomes.`
    },
    {
      gate: "Current Sensor Reliability",
      passed: avgReliability >= 75 && !hasFaultySensor,
      detail: hasFaultySensor ? `Faulty/disconnected sensor detected (avg reliability ${avgReliability}/100).` : `Average reliability ${avgReliability}/100 (acceptable >= 75).`
    },
    {
      gate: "Safety Constraint Clearance",
      passed: safetyPermitsAutoReuse,
      detail: safetyPermitsAutoReuse ? `Policy permits automated evaluation for ${predictedClass}.` : `${predictedClass} prohibits automatic historical reuse; human approval or safety hold required.`
    }
  ];
  const canReuse = gateChecks.every((g) => g.passed) && topResponse !== null && topResponse !== "NONE";
  let reason;
  if (canReuse) {
    reason = `Validated reuse approved: ${matches.length} similar ${predictedClass} events (avg similarity ${(avgSimilarity * 100).toFixed(1)}%) with ${successfulMatches.length} verified successes using ${topResponse}. All reliability and safety gates passed.`;
  } else {
    const failed = gateChecks.filter((g) => !g.passed).map((g) => g.gate);
    reason = `Historical reuse rejected (${failed.join(", ")}). Falling back to new policy decision evaluation.`;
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
    matches: matches.slice(0, 12)
  };
}

// server/intelligence/incidentReporter.ts
import crypto4 from "crypto";

// server/lib/gemini.ts
import { GoogleGenAI } from "@google/genai";
var cachedClient = null;
function isGeminiConfigured() {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== "MY_GEMINI_API_KEY" && key.length > 8);
}
function getGeminiClient() {
  if (!isGeminiConfigured()) return null;
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } }
    });
  }
  return cachedClient;
}

// server/intelligence/incidentReporter.ts
function formatReadings(t) {
  const parts = [
    `Temperature: ${t.temperature !== null ? `${t.temperature} \xB0C` : "MISSING"} [${t.sensor_status.temperature}]`,
    `Humidity: ${t.humidity !== null ? `${t.humidity} % RH` : "MISSING"} [${t.sensor_status.humidity}]`,
    `MQ-2 Gas (raw ADC, uncalibrated): ${t.gas_level !== null ? t.gas_level : "MISSING"} [${t.sensor_status.gas_level}]`,
    `MQ-135 Air Quality (raw ADC, uncalibrated): ${t.air_quality !== null ? t.air_quality : "MISSING"} [${t.sensor_status.air_quality}]`,
    `PIR Motion: ${t.motion !== null ? t.motion ? "Detected" : "Clear" : "MISSING"} [${t.sensor_status.motion}]`,
    `LDR Light: ${t.light_level !== null ? t.light_level ? "Bright" : "Dark" : "MISSING"} [${t.sensor_status.light_level}]`,
    `LM393 Sound: ${t.sound_level !== null ? t.sound_level ? "Detected" : "Quiet" : "MISSING"} [${t.sensor_status.sound_level}]`
  ];
  return `${parts.join(" | ")} (Source: ${t.source}, Device: ${t.device_id})`;
}
function buildDeterministicSections(ctx, incidentId) {
  const { event, telemetry, healthRecords, prediction, explanation, decision, command, verification } = ctx;
  const unhealthy = healthRecords.filter((h) => h.health_status !== "HEALTHY");
  const healthLine = unhealthy.length === 0 ? `All ${healthRecords.length} channels HEALTHY (heuristic average ${event.sensor_health_avg}/100 \u2014 not calibrated probability).` : `${unhealthy.length} channel(s) flagged: ${unhealthy.map((u) => `${u.sensor_key}=${u.health_status} (${u.detected_fault ?? "warning"}, ${u.reliability_score}/100)`).join("; ")}.`;
  const predLine = prediction ? `${prediction.predicted_class} at ${(prediction.confidence * 100).toFixed(1)}% confidence using ${prediction.model_version} (metrics from synthetic validation dataset).` : `${event.event_type} (no separate prediction packet linked).`;
  const shapLine = explanation ? `${explanation.explanation_text} Note: ${explanation.causality_disclaimer}` : `Top contributing feature recorded: ${event.shap_top_feature}.`;
  const histLine = decision ? `Found ${decision.historical_evaluation.similar_events_found} similar events (threshold ${decision.historical_evaluation.threshold_required}, mean similarity ${(decision.historical_evaluation.avg_similarity * 100).toFixed(1)}%). ${decision.historical_evaluation.reason}` : "Historical comparison not attached to this event.";
  const cmdLine = command ? `${command.action} ${command.actuator_id} (${command.is_simulated ? "SIMULATED ACTUATOR" : "HARDWARE MODE"}) \u2014 status ${command.status}. ${command.acknowledgement_note}` : "No actuator command dispatched.";
  const verLine = verification ? `Outcome: ${verification.outcome} after ${verification.elapsed_seconds}s. ${verification.evidence_summary}` : `Outcome: ${event.verification_outcome}.`;
  const diagLine = verification && verification.failure_diagnosis.length > 0 ? verification.failure_diagnosis.join(" ") : "No failure diagnosis triggered.";
  const nextSteps = verification?.outcome === "RESPONSE_FAILED" ? "Inspect actuator hardware availability, verify sensor calibration, and confirm environment visually before clearing." : decision?.requires_human_approval ? "Operator review required: inspect site safely, evaluate gas/fire risk, and approve or reject mitigation." : unhealthy.length > 0 ? "Inspect flagged sensor wiring and power rail before re-enabling autonomous control." : "Continue standard monitoring and retain event outcome in Historical Intelligence for future similarity checks.";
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
    decision_explanation: decision?.decision_explanation ?? "Policy decision trace unavailable.",
    actuator_command: cmdLine,
    response_verification: verLine,
    failure_diagnosis: diagLine,
    final_system_status: event.final_status,
    recommended_next_steps: nextSteps
  };
}
async function generateIncidentReport(ctx) {
  const incidentId = `INC-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10).replace(/-/g, "")}-${crypto4.randomBytes(2).toString("hex").toUpperCase()}`;
  const sections = buildDeterministicSections(ctx, incidentId);
  const structuredEvidence = {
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
      lm393_sound: ctx.telemetry.sound_level
    },
    sensor_health: ctx.healthRecords.map((h) => ({
      sensor: h.sensor_key,
      status: h.health_status,
      reliability_heuristic: h.reliability_score,
      fault: h.detected_fault
    })),
    prediction: ctx.prediction ? {
      class: ctx.prediction.predicted_class,
      confidence: ctx.prediction.confidence,
      model_version: ctx.prediction.model_version
    } : null,
    shap_top: ctx.explanation?.contributions.slice(0, 4).map((c) => ({
      feature: c.feature,
      contribution: c.contribution
    })),
    decision: ctx.decision ? {
      mode: ctx.decision.decision_mode,
      selected: ctx.decision.selected_action_label,
      requires_human_approval: ctx.decision.requires_human_approval,
      historical_matches: ctx.decision.historical_evaluation.similar_events_found
    } : null,
    command: ctx.command ? {
      actuator: ctx.command.actuator_id,
      status: ctx.command.status,
      is_simulated: ctx.command.is_simulated
    } : null,
    verification: ctx.verification ? {
      outcome: ctx.verification.outcome,
      deltas: ctx.verification.observed_deltas,
      diagnosis: ctx.verification.failure_diagnosis
    } : null
  };
  let narrativeSummary = `Incident ${incidentId} classified as ${sections.event_classification}. ${sections.ml_prediction} ${sections.shap_explanation} Action: ${sections.selected_response}. Verification: ${sections.response_verification}`;
  let generator = "deterministic_fallback";
  let generatorNote = "Generated with deterministic structured template (no LLM API key configured).";
  let status = "LLM_FALLBACK";
  const ai = getGeminiClient();
  if (ai) {
    try {
      const prompt = [
        "Write a concise, objective, operator-ready environmental incident summary (4 to 6 sentences) strictly using the provided structured XIoT evidence JSON.",
        "Critical rules:",
        "- Do NOT invent or alter any sensor values, predictions, SHAP numbers, historical event counts, actuator states, or verification outcomes.",
        "- Never label raw MQ-2 or MQ-135 ADC values as calibrated ppm or CO2.",
        "- Clearly state if the actuator was simulated rather than real physical hardware.",
        "- Clearly note that SHAP describes model feature influence, not physical causality.",
        "",
        "Evidence JSON:",
        JSON.stringify(structuredEvidence, null, 2)
      ].join("\n");
      const interactionPromise = ai.interactions.create({
        model: "gemini-helium",
        input: prompt,
        system_instruction: "You are an industrial IoT incident reporting writer. Be factual, concise, and faithful strictly to provided structured telemetry evidence.",
        generation_config: { thinking_level: "minimal" },
        store: false
      });
      const timeoutPromise = new Promise(
        (_, reject) => setTimeout(() => reject(new Error("Gemini request timed out after 8s")), 8e3)
      );
      const interaction = await Promise.race([interactionPromise, timeoutPromise]);
      const text = interaction.output_text?.trim();
      if (text && text.length > 20) {
        narrativeSummary = text;
        generator = "gemini-helium";
        generatorNote = "Narrative generated via server-side Gemini Interactions API strictly grounded in structured evidence.";
        status = "FINAL";
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown LLM error";
      generatorNote = `Gemini API unavailable (${msg.slice(0, 120)}); fell back to deterministic structured report.`;
      status = "LLM_FALLBACK";
    }
  }
  return {
    id: `rep-${crypto4.randomBytes(5).toString("hex")}`,
    incident_id: incidentId,
    event_id: ctx.event.id,
    created_at: (/* @__PURE__ */ new Date()).toISOString(),
    generator,
    generator_note: generatorNote,
    status,
    event_classification: ctx.event.event_type,
    final_system_status: ctx.event.final_status,
    narrative_summary: narrativeSummary,
    sections,
    structured_evidence: structuredEvidence
  };
}

// server/intelligence/notificationEngine.ts
import crypto5 from "crypto";
var NotificationEngine = class {
  constructor() {
    this.lastSentByKey = /* @__PURE__ */ new Map();
  }
  maybeEmit(params) {
    const {
      trigger_type,
      severity,
      subject,
      message,
      event_id,
      dedupeKey,
      config,
      nowMs = Date.now()
    } = params;
    const cooldownMs = Math.max(5, config.notification_cooldown_seconds) * 1e3;
    const prev = this.lastSentByKey.get(dedupeKey);
    const suppressed = prev !== void 0 && nowMs - prev < cooldownMs;
    const records = [];
    const channels = [
      {
        channel: "EMAIL",
        recipient: config.notifications_email_recipient || "ops-alerts@xiot.local",
        enabled: config.notifications_email_enabled
      },
      {
        channel: "SMS",
        recipient: config.notifications_sms_recipient || "not-configured",
        enabled: config.notifications_sms_enabled
      }
    ];
    for (const ch of channels) {
      if (!ch.enabled) continue;
      records.push({
        id: `ntf-${crypto5.randomBytes(4).toString("hex")}`,
        timestamp: new Date(nowMs).toISOString(),
        trigger_type,
        severity,
        channel: ch.channel,
        recipient: ch.recipient,
        subject,
        message: suppressed ? `[Suppressed within ${config.notification_cooldown_seconds}s cooldown] ${message}` : message,
        delivery_status: suppressed ? "SUPPRESSED_COOLDOWN" : "SIMULATED_DISPATCH",
        event_id,
        retry_count: 0
      });
    }
    if (!suppressed && records.length > 0) {
      this.lastSentByKey.set(dedupeKey, nowMs);
    }
    return records;
  }
  clearCooldowns() {
    this.lastSentByKey.clear();
  }
};

// server/intelligence/randomForest.ts
import crypto6 from "crypto";
var FEATURE_ORDER = [
  "temperature",
  "humidity",
  "gas_level",
  "air_quality",
  "motion",
  "light_level",
  "sound_level"
];
var CLASS_INDEX = new Map(
  ALL_ENVIRONMENTAL_CLASSES.map((c, i) => [c, i])
);
var NUM_CLASSES = ALL_ENVIRONMENTAL_CLASSES.length;
var NUM_FEATURES = FEATURE_ORDER.length;
var SeededRandom = class {
  constructor(seed) {
    this.s = seed >>> 0;
  }
  next() {
    this.s = this.s * 1664525 + 1013904223 >>> 0;
    return this.s / 4294967295;
  }
  range(min, max) {
    return min + this.next() * (max - min);
  }
  int(maxExclusive) {
    return Math.floor(this.next() * maxExclusive);
  }
};
function giniImpurity(counts, total) {
  if (total === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < counts.length; i++) {
    const p = counts[i] / total;
    sumSq += p * p;
  }
  return 1 - sumSq;
}
function classDistribution(rows) {
  const counts = new Array(NUM_CLASSES).fill(0);
  for (const r of rows) counts[r.label] += 1;
  const total = rows.length || 1;
  return counts.map((c) => c / total);
}
function buildTree(rows, depth, maxDepth, minSamplesSplit, rng) {
  const dist = classDistribution(rows);
  const maxProb = Math.max(...dist);
  if (depth >= maxDepth || rows.length < minSamplesSplit || maxProb === 1) {
    return { isLeaf: true, classDist: dist, sampleCount: rows.length };
  }
  const featureCandidates = [];
  const pool = FEATURE_ORDER.map((_, idx) => idx);
  const k = Math.max(2, Math.floor(Math.sqrt(NUM_FEATURES)) + 1);
  for (let i = 0; i < k && pool.length > 0; i++) {
    const pickIdx = rng.int(pool.length);
    featureCandidates.push(pool.splice(pickIdx, 1)[0]);
  }
  const parentCounts = new Array(NUM_CLASSES).fill(0);
  for (const r of rows) parentCounts[r.label] += 1;
  const parentGini = giniImpurity(parentCounts, rows.length);
  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeft = [];
  let bestRight = [];
  for (const fIdx of featureCandidates) {
    const vals = rows.map((r) => r.features[fIdx]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    if (minV === maxV) continue;
    const uniqueSorted = Array.from(new Set(vals)).sort((a, b) => a - b);
    const step = Math.max(1, Math.floor(uniqueSorted.length / 10));
    for (let t = 0; t < uniqueSorted.length - 1; t += step) {
      const thresh = (uniqueSorted[t] + uniqueSorted[Math.min(t + 1, uniqueSorted.length - 1)]) / 2;
      const leftCounts = new Array(NUM_CLASSES).fill(0);
      const rightCounts = new Array(NUM_CLASSES).fill(0);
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
      const weightedGini = leftN / rows.length * giniImpurity(leftCounts, leftN) + rightN / rows.length * giniImpurity(rightCounts, rightN);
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
    right: buildTree(bestRight, depth + 1, maxDepth, minSamplesSplit, rng)
  };
}
function predictTree(node, features) {
  let cur = node;
  while (!cur.isLeaf && cur.featureIndex !== void 0 && cur.threshold !== void 0) {
    if (features[cur.featureIndex] <= cur.threshold) {
      cur = cur.left ?? cur;
    } else {
      cur = cur.right ?? cur;
    }
  }
  return cur.classDist;
}
function generateSyntheticDataset(samplesPerClass = 150, seed = 202612) {
  const rng = new SeededRandom(seed);
  const rows = [];
  const push = (label, temp, hum, gas, aq, motion, light, sound) => {
    rows.push({
      features: [temp, hum, gas, aq, motion, light, sound],
      label: CLASS_INDEX.get(label)
    });
  };
  for (let i = 0; i < samplesPerClass; i++) {
    push(
      "NORMAL",
      rng.range(19, 29),
      rng.range(36, 68),
      rng.range(240, 920),
      rng.range(220, 900),
      rng.next() > 0.7 ? 1 : 0,
      1,
      rng.next() > 0.85 ? 1 : 0
    );
    push(
      "GAS_HAZARD",
      rng.range(20, 34.5),
      rng.range(35, 72),
      rng.range(2200, 3650),
      rng.range(950, 1950),
      rng.next() > 0.5 ? 1 : 0,
      rng.next() > 0.25 ? 1 : 0,
      rng.next() > 0.6 ? 1 : 0
    );
    push(
      "POOR_AIR_QUALITY",
      rng.range(21, 31.5),
      rng.range(42, 76),
      rng.range(450, 1280),
      rng.range(1850, 3300),
      rng.next() > 0.45 ? 1 : 0,
      1,
      rng.next() > 0.7 ? 1 : 0
    );
    push(
      "TEMPERATURE_HAZARD",
      rng.range(32.5, 44.5),
      rng.range(26, 62),
      rng.range(350, 1050),
      rng.range(350, 1100),
      rng.next() > 0.4 ? 1 : 0,
      1,
      rng.next() > 0.75 ? 1 : 0
    );
    push(
      "HIGH_ACTIVITY",
      rng.range(20.5, 29),
      rng.range(38, 66),
      rng.range(300, 920),
      rng.range(300, 950),
      1,
      1,
      1
    );
    push(
      "LOW_LIGHT",
      rng.range(18.5, 28.5),
      rng.range(36, 68),
      rng.range(250, 900),
      rng.range(230, 880),
      rng.next() > 0.3 ? 1 : 0,
      0,
      rng.next() > 0.75 ? 1 : 0
    );
    push(
      "FIRE_SUSPECTED",
      rng.range(47, 68),
      rng.range(10, 33),
      rng.range(2650, 3950),
      rng.range(2450, 3900),
      rng.next() > 0.3 ? 1 : 0,
      rng.next() > 0.3 ? 1 : 0,
      rng.next() > 0.35 ? 1 : 0
    );
    push(
      "CRITICAL_ENVIRONMENT",
      rng.range(41.5, 58),
      rng.range(72, 96),
      rng.range(3100, 4020),
      rng.range(2950, 4e3),
      rng.next() > 0.25 ? 1 : 0,
      rng.next() > 0.5 ? 0 : 1,
      1
    );
    const variant = i % 3;
    if (variant === 0) {
      push("SENSOR_ANOMALY", rng.range(-8, 4), rng.range(8, 22), rng.range(0, 90), rng.range(0, 90), 0, 1, 0);
    } else if (variant === 1) {
      push("SENSOR_ANOMALY", rng.range(64, 79), rng.range(88, 99), rng.range(0, 120), rng.range(0, 120), 0, 0, 0);
    } else {
      push("SENSOR_ANOMALY", rng.range(18, 28), rng.range(40, 60), rng.range(3850, 4095), rng.range(0, 110), 0, 1, 0);
    }
  }
  return rows;
}
var RandomForestEnvironmentalModel = class {
  constructor(nEstimators = 35, maxDepth = 9, seed = 4242) {
    this.modelName = "Random Forest Environmental Classifier";
    this.modelVersion = "rf-env-v1.0-synth";
    this.trees = [];
    const dataset = generateSyntheticDataset(150, 202612);
    const rng = new SeededRandom(seed);
    const train = [];
    const test = [];
    for (let c = 0; c < NUM_CLASSES; c++) {
      const classRows = dataset.filter((r) => r.label === c);
      for (let i = classRows.length - 1; i > 0; i--) {
        const j = rng.int(i + 1);
        [classRows[i], classRows[j]] = [classRows[j], classRows[i]];
      }
      const splitIdx = Math.floor(classRows.length * 0.75);
      train.push(...classRows.slice(0, splitIdx));
      test.push(...classRows.slice(splitIdx));
    }
    for (let t = 0; t < nEstimators; t++) {
      const bootstrap = [];
      for (let i = 0; i < train.length; i++) {
        bootstrap.push(train[rng.int(train.length)]);
      }
      this.trees.push(buildTree(bootstrap, 0, maxDepth, 4, rng));
    }
    this.baselinePrior = new Array(NUM_CLASSES).fill(0);
    for (const tree of this.trees) {
      for (let c = 0; c < NUM_CLASSES; c++) {
        this.baselinePrior[c] += tree.classDist[c] / this.trees.length;
      }
    }
    const cm = Array.from(
      { length: NUM_CLASSES },
      () => new Array(NUM_CLASSES).fill(0)
    );
    let correct = 0;
    const globalAbsContrib = new Array(NUM_FEATURES).fill(0);
    for (const row of test) {
      const probs = this.predictProbabilitiesVector(row.features);
      let pred = 0;
      for (let c = 1; c < NUM_CLASSES; c++) {
        if (probs[c] > probs[pred]) pred = c;
      }
      cm[row.label][pred] += 1;
      if (pred === row.label) correct += 1;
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
      const f1 = precision + recall === 0 ? 0 : 2 * precision * recall / (precision + recall);
      return {
        label,
        support,
        precision: Number(precision.toFixed(4)),
        recall: Number(recall.toFixed(4)),
        f1: Number(f1.toFixed(4))
      };
    });
    const macroPrecision = perClass.reduce((s, r) => s + r.precision, 0) / NUM_CLASSES;
    const macroRecall = perClass.reduce((s, r) => s + r.recall, 0) / NUM_CLASSES;
    const macroF1 = perClass.reduce((s, r) => s + r.f1, 0) / NUM_CLASSES;
    const totalImp = globalAbsContrib.reduce((s, v) => s + v, 0) || 1;
    const globalFeatureImportance = FEATURE_ORDER.map((feature, idx) => ({
      feature,
      label: SENSOR_METADATA[feature].label,
      mean_abs_importance: Number((globalAbsContrib[idx] / totalImp).toFixed(4))
    })).sort((a, b) => b.mean_abs_importance - a.mean_abs_importance);
    this.evaluation = {
      model_name: this.modelName,
      model_version: this.modelVersion,
      trained_at: (/* @__PURE__ */ new Date()).toISOString(),
      dataset_label: "Synthetic Validation Dataset (NOT real-world sensor accuracy)",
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
      global_feature_importance: globalFeatureImportance
    };
  }
  predictProbabilitiesVector(features) {
    const agg = new Array(NUM_CLASSES).fill(0);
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
  computeTreePathContributions(features, targetClassIndex) {
    const contrib = new Array(NUM_FEATURES).fill(0);
    const invT = 1 / this.trees.length;
    for (const tree of this.trees) {
      let cur = tree;
      while (!cur.isLeaf && cur.featureIndex !== void 0 && cur.threshold !== void 0) {
        const next = features[cur.featureIndex] <= cur.threshold ? cur.left : cur.right;
        if (!next) break;
        const delta = next.classDist[targetClassIndex] - cur.classDist[targetClassIndex];
        contrib[cur.featureIndex] += delta * invT;
        cur = next;
      }
    }
    return contrib;
  }
  encodeTelemetry(reading) {
    const unavailable = [];
    const nominalDefaults = {
      temperature: 23.5,
      humidity: 50,
      gas_level: 480,
      air_quality: 420,
      motion: 0,
      light_level: 1,
      sound_level: 0
    };
    const featureMap = {};
    const vector = FEATURE_ORDER.map((key) => {
      const raw = reading[key];
      const status = reading.sensor_status[key];
      if (raw === null || status === "DISCONNECTED" || status === "MISSING" || status === "INVALID") {
        unavailable.push(key);
        featureMap[key] = nominalDefaults[key];
        return nominalDefaults[key];
      }
      const num = typeof raw === "boolean" ? raw ? 1 : 0 : raw;
      featureMap[key] = num;
      return num;
    });
    return { vector, featureMap, unavailable };
  }
  predict(reading, healthRecords) {
    const { vector, featureMap, unavailable } = this.encodeTelemetry(reading);
    const probsVec = this.predictProbabilitiesVector(vector);
    const degraded = healthRecords.filter((h) => h.health_status === "FAULTY" || h.health_status === "DISCONNECTED" || h.health_status === "DEGRADED").map((h) => h.sensor_key);
    const probabilities = ALL_ENVIRONMENTAL_CLASSES.map((label, idx) => ({
      label,
      probability: Number(probsVec[idx].toFixed(4))
    })).sort((a, b) => b.probability - a.probability);
    let predictedClass = probabilities[0].label;
    let confidence = probabilities[0].probability;
    const faultyCount = healthRecords.filter(
      (h) => h.health_status === "FAULTY" || h.health_status === "DISCONNECTED"
    ).length;
    if (faultyCount >= 1 && predictedClass === "NORMAL") {
      predictedClass = "SENSOR_ANOMALY";
      const anomalyEntry = probabilities.find((p) => p.label === "SENSOR_ANOMALY");
      confidence = Math.max(0.55, anomalyEntry?.probability ?? 0.55);
    }
    return {
      id: `pred-${crypto6.randomBytes(5).toString("hex")}`,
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
      metrics_basis: "synthetic_validation"
    };
  }
};
var sharedModel = null;
function getEnvironmentalModel() {
  if (!sharedModel) {
    sharedModel = new RandomForestEnvironmentalModel(35, 9, 4242);
  }
  return sharedModel;
}

// server/intelligence/sensorHealth.ts
import crypto7 from "crypto";
var ALL_KEYS = [
  "temperature",
  "humidity",
  "gas_level",
  "air_quality",
  "motion",
  "light_level",
  "sound_level"
];
var MAX_RATE_OF_CHANGE = {
  temperature: 6,
  // °C per tick
  humidity: 14,
  // % RH per tick
  gas_level: 850,
  // raw ADC per tick
  air_quality: 800
  // raw ADC per tick
};
var PLAUSIBLE_RANGE = {
  temperature: [-5, 75],
  humidity: [5, 99],
  gas_level: [50, 4050],
  air_quality: [50, 4050]
};
function stdDev(nums) {
  if (nums.length < 2) return 0;
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const variance = nums.reduce((acc, n) => acc + (n - mean) ** 2, 0) / nums.length;
  return Math.sqrt(variance);
}
function assessSensorHealth(latest, history, staleThresholdSeconds = 12, nowMs = Date.now()) {
  const recent = [...history.filter((h) => h.device_id === latest.device_id).slice(-7), latest];
  const ageSeconds = Math.max(0, (nowMs - Date.parse(latest.timestamp)) / 1e3);
  const isStale = Number.isFinite(ageSeconds) && ageSeconds > staleThresholdSeconds;
  return ALL_KEYS.map((key) => {
    const meta = SENSOR_METADATA[key];
    const validity = latest.sensor_status[key];
    const value = latest[key];
    const groundTruth = latest.ground_truth ? latest.ground_truth[key] : void 0;
    const evidence = [];
    const checks = {
      freshness: isStale ? "FAIL" : "PASS",
      plausible_range: "PASS",
      rate_of_change: "PASS",
      stuck_check: "PASS",
      noise_check: "PASS",
      cross_sensor: "PASS"
    };
    let score = 98;
    let detectedFault = null;
    let healthStatus = "HEALTHY";
    if (isStale) {
      score -= 45;
      checks.freshness = "FAIL";
      detectedFault = "STALE_TELEMETRY";
      evidence.push(`Last reading is ${Math.round(ageSeconds)}s old (threshold: ${staleThresholdSeconds}s).`);
    }
    if (validity === "DISCONNECTED") {
      return {
        id: `sh-${crypto7.randomBytes(4).toString("hex")}`,
        device_id: latest.device_id,
        sensor_key: key,
        timestamp: latest.timestamp,
        health_status: "DISCONNECTED",
        validity_status: validity,
        reliability_score: 0,
        score_is_heuristic: true,
        detected_fault: "DISCONNECTED",
        reported_value: null,
        ground_truth_value: groundTruth,
        evidence: [`${meta.label} (${meta.esp32Sensor}, ${meta.esp32Pin}) reported DISCONNECTED with no signal.`],
        checks: { ...checks, plausible_range: "FAIL" }
      };
    }
    if (validity === "MISSING" || value === null) {
      const missingCount = recent.filter((r) => r[key] === null).length;
      return {
        id: `sh-${crypto7.randomBytes(4).toString("hex")}`,
        device_id: latest.device_id,
        sensor_key: key,
        timestamp: latest.timestamp,
        health_status: missingCount >= 2 ? "FAULTY" : "DEGRADED",
        validity_status: "MISSING",
        reliability_score: Math.max(10, 45 - missingCount * 10),
        score_is_heuristic: true,
        detected_fault: missingCount >= 2 ? "INTERMITTENT_MISSING" : "MISSING_READING",
        reported_value: null,
        ground_truth_value: groundTruth,
        evidence: [
          `${meta.label} value is missing in current packet (never coerced to zero).`,
          `${missingCount} of last ${recent.length} packets were missing for this channel.`
        ],
        checks: { ...checks, plausible_range: "FAIL" }
      };
    }
    if (validity === "INVALID") {
      return {
        id: `sh-${crypto7.randomBytes(4).toString("hex")}`,
        device_id: latest.device_id,
        sensor_key: key,
        timestamp: latest.timestamp,
        health_status: "FAULTY",
        validity_status: "INVALID",
        reliability_score: 12,
        score_is_heuristic: true,
        detected_fault: "INVALID_READING",
        reported_value: value,
        ground_truth_value: groundTruth,
        evidence: [`${meta.label} reported an invalid or out-of-spec value: ${String(value)}.`],
        checks: { ...checks, plausible_range: "FAIL" }
      };
    }
    const missingRecent = recent.filter((r) => r[key] === null).length;
    if (missingRecent >= 2) {
      score -= 28;
      detectedFault = detectedFault ?? "INTERMITTENT_DROPOUTS";
      checks.freshness = "WARN";
      evidence.push(`${missingRecent} missing readings detected in the last ${recent.length} packets.`);
    }
    if (!meta.isBoolean && typeof value === "number") {
      const nKey = key;
      const [lo, hi] = PLAUSIBLE_RANGE[nKey];
      if (value < lo || value > hi) {
        score -= 40;
        checks.plausible_range = "FAIL";
        detectedFault = "IMPLAUSIBLE_VALUE";
        evidence.push(`Reading ${value} ${meta.unit} falls outside plausible range [${lo}, ${hi}].`);
      }
      const numericSeries = recent.map((r) => r[nKey]).filter((v) => typeof v === "number");
      if (numericSeries.length >= 5) {
        const tail5 = numericSeries.slice(-5);
        const allSame = tail5.every((v) => v === tail5[0]);
        if (allSame) {
          score -= 48;
          checks.stuck_check = "FAIL";
          detectedFault = "STUCK_SENSOR";
          evidence.push(`Last 5 readings are strictly identical (${tail5[0]} ${meta.unit}) with zero micro-jitter.`);
        }
      }
      if (numericSeries.length >= 2) {
        const prev = numericSeries[numericSeries.length - 2];
        const delta = Math.abs(value - prev);
        if (delta > MAX_RATE_OF_CHANGE[nKey]) {
          score -= 34;
          checks.rate_of_change = "FAIL";
          detectedFault = detectedFault ?? "ABRUPT_SPIKE_OR_NOISE";
          evidence.push(
            `Single-step delta of ${delta.toFixed(1)} ${meta.unit} exceeds max plausible step ${MAX_RATE_OF_CHANGE[nKey]}.`
          );
        }
      }
      if (numericSeries.length >= 5) {
        const sd = stdDev(numericSeries);
        const noiseThreshold = nKey === "temperature" ? 3.5 : nKey === "humidity" ? 7.5 : 320;
        if (sd > noiseThreshold) {
          score -= 26;
          checks.noise_check = "WARN";
          detectedFault = detectedFault ?? "NOISY_CHANNEL";
          evidence.push(`Rolling std deviation (${sd.toFixed(1)} ${meta.unit}) exceeds stability threshold ${noiseThreshold}.`);
        }
      }
      if (typeof groundTruth === "number") {
        const bias = value - groundTruth;
        const biasThreshold = nKey === "temperature" ? 4.5 : nKey === "humidity" ? 10 : 500;
        if (Math.abs(bias) >= biasThreshold) {
          score -= 42;
          checks.cross_sensor = "FAIL";
          detectedFault = bias > 0 ? "BIASED_HIGH" : "BIASED_LOW";
          evidence.push(
            `Reported value (${value} ${meta.unit}) diverges from simulated ground truth (${groundTruth} ${meta.unit}) by ${bias > 0 ? "+" : ""}${bias.toFixed(1)} ${meta.unit}.`
          );
        }
      } else if (nKey === "temperature" && typeof latest.humidity === "number") {
        if (value > 45 && latest.humidity > 82 && (latest.gas_level ?? 0) < 700) {
          score -= 18;
          checks.cross_sensor = "WARN";
          evidence.push("Extreme heat + high humidity with flat MQ-2 reading; verify DHT11 placement and integrity.");
        }
      }
      if (nKey === "gas_level" && latest.ground_truth === void 0 && typeof latest.air_quality === "number") {
        if (value > 2400 && latest.air_quality < 480) {
          score -= 16;
          checks.cross_sensor = "WARN";
          evidence.push("MQ-2 raw ADC spiked sharply while MQ-135 remained near baseline; inspect sensor drift or bias.");
        }
      }
    } else if (meta.isBoolean && typeof value === "boolean") {
      const boolSeries = recent.map((r) => r[key]).filter((v) => typeof v === "boolean");
      let flips = 0;
      for (let i = 1; i < boolSeries.length; i++) {
        if (boolSeries[i] !== boolSeries[i - 1]) flips += 1;
      }
      if (flips >= 3) {
        score -= 28;
        checks.noise_check = "WARN";
        detectedFault = "UNSTABLE_DIGITAL_BOUNCE";
        evidence.push(`Digital output toggled ${flips} times across last ${boolSeries.length} packets.`);
      }
      if (typeof groundTruth === "boolean" && value !== groundTruth) {
        score -= 36;
        checks.cross_sensor = "FAIL";
        detectedFault = detectedFault ?? "DIGITAL_STATE_MISMATCH";
        evidence.push(`Reported digital state (${String(value)}) differs from simulated ground truth (${String(groundTruth)}).`);
      }
    }
    score = Math.max(0, Math.min(100, Math.round(score)));
    if (evidence.length === 0) {
      evidence.push(
        `All freshness, range, rate-of-change, and stability checks passed for ${meta.label} (${meta.esp32Sensor}).`
      );
    }
    if (isStale) {
      healthStatus = "STALE";
    } else if (score < 58) {
      healthStatus = "FAULTY";
    } else if (score < 82) {
      healthStatus = "DEGRADED";
    } else {
      healthStatus = "HEALTHY";
    }
    return {
      id: `sh-${crypto7.randomBytes(4).toString("hex")}`,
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
      checks
    };
  });
}

// server/intelligence/shapExplainer.ts
import crypto8 from "crypto";
function explainPredictionWithShap(model, reading, prediction, healthRecords) {
  const targetIdx = ALL_ENVIRONMENTAL_CLASSES.indexOf(prediction.predicted_class);
  const vector = FEATURE_ORDER.map((k) => prediction.input_features[k]);
  const baseValue = model.baselinePrior[targetIdx] ?? 1 / ALL_ENVIRONMENTAL_CLASSES.length;
  const rawContribs = model.computeTreePathContributions(vector, targetIdx);
  const healthByKey = new Map(healthRecords.map((h) => [h.sensor_key, h]));
  const contributions = FEATURE_ORDER.map((key, idx) => {
    const val = rawContribs[idx];
    const health = healthByKey.get(key)?.health_status ?? "UNKNOWN";
    const rounded = Number(val.toFixed(4));
    return {
      feature: key,
      label: SENSOR_METADATA[key].label,
      value: reading[key],
      raw_encoded_value: prediction.input_features[key],
      contribution: rounded,
      abs_contribution: Number(Math.abs(rounded).toFixed(4)),
      direction: rounded > 2e-3 ? "positive" : rounded < -2e-3 ? "negative" : "neutral",
      sensor_health: health
    };
  }).sort((a, b) => b.abs_contribution - a.abs_contribution);
  const modelProb = model.predictProbabilitiesVector(vector)[targetIdx] ?? prediction.confidence;
  const reconstructed = Number(
    (baseValue + rawContribs.reduce((sum, c) => sum + c, 0)).toFixed(4)
  );
  const sensorCaveats = [];
  for (const h of healthRecords) {
    if (h.health_status === "FAULTY" || h.health_status === "DISCONNECTED" || h.health_status === "STALE") {
      sensorCaveats.push(
        `${SENSOR_METADATA[h.sensor_key].label} is ${h.health_status} (${h.detected_fault ?? "integrity warning"}, reliability ${h.reliability_score}/100). Treat its model influence with caution.`
      );
    }
  }
  const positives = contributions.filter((c) => c.contribution > 0.015).slice(0, 2);
  const negatives = contributions.filter((c) => c.contribution < -0.015).slice(0, 1);
  let explanationText;
  if (positives.length >= 2) {
    explanationText = `${positives[0].label} (${positives[0].contribution >= 0 ? "+" : ""}${positives[0].contribution.toFixed(3)}) and ${positives[1].label} (${positives[1].contribution >= 0 ? "+" : ""}${positives[1].contribution.toFixed(3)}) contributed most strongly toward the ${prediction.predicted_class} prediction.`;
  } else if (positives.length === 1) {
    explanationText = `${positives[0].label} (${positives[0].contribution >= 0 ? "+" : ""}${positives[0].contribution.toFixed(3)}) contributed most strongly toward the ${prediction.predicted_class} prediction.`;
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
    id: `shap-${crypto8.randomBytes(5).toString("hex")}`,
    prediction_id: prediction.id,
    telemetry_id: reading.id,
    timestamp: reading.timestamp,
    target_class: prediction.predicted_class,
    base_value: Number(baseValue.toFixed(4)),
    predicted_probability: Number(modelProb.toFixed(4)),
    contributions,
    reconstructed_probability: reconstructed,
    explanation_text: explanationText,
    causality_disclaimer: "SHAP values explain how features influenced the Random Forest model probability \u2014 they do not prove physical causality or independently diagnose physical sensor faults.",
    sensor_caveats: sensorCaveats,
    method: "tree_path_shap_rf"
  };
}

// server/intelligence/verificationEngine.ts
import crypto9 from "crypto";
function applyActuatorFaultMode(actuator, faultMode) {
  actuator.fault_mode = faultMode;
  if (faultMode === "NOT_INSTALLED") {
    actuator.installed = false;
    actuator.operational_status = "NOT_INSTALLED";
    actuator.is_active = false;
  } else if (faultMode === "FAULTY") {
    actuator.installed = true;
    actuator.operational_status = "FAULTY";
    actuator.is_active = false;
  } else if (faultMode === "UNRESPONSIVE") {
    actuator.installed = true;
    actuator.operational_status = "UNRESPONSIVE";
  } else {
    actuator.installed = true;
    actuator.operational_status = "OPERATIONAL";
  }
  return actuator;
}
function issueActuatorCommand(params) {
  const { decisionId, eventId, deviceId, actuator, action, isSimulated } = params;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const cmdId = `cmd-${crypto9.randomBytes(5).toString("hex")}`;
  actuator.last_command_at = now;
  actuator.last_command_id = cmdId;
  actuator.is_simulated = isSimulated;
  if (!isSimulated) {
    actuator.last_acknowledged = false;
    return {
      id: cmdId,
      decision_id: decisionId,
      event_id: eventId,
      device_id: deviceId,
      actuator_id: actuator.id,
      action,
      requested_at: now,
      acknowledged: false,
      acknowledgement_note: "No physical hardware actuator controller connected; simulated execution blocked for safety.",
      is_simulated: false,
      status: "SIMULATION_ONLY_HOLD"
    };
  }
  if (!actuator.installed || actuator.fault_mode === "NOT_INSTALLED") {
    actuator.is_active = false;
    actuator.last_acknowledged = false;
    return {
      id: cmdId,
      decision_id: decisionId,
      event_id: eventId,
      device_id: deviceId,
      actuator_id: actuator.id,
      action,
      requested_at: now,
      acknowledged: false,
      acknowledgement_note: `${actuator.name} is NOT INSTALLED in this environment.`,
      is_simulated: true,
      status: "BLOCKED_NOT_INSTALLED"
    };
  }
  if (actuator.fault_mode === "FAULTY") {
    actuator.is_active = false;
    actuator.last_acknowledged = false;
    return {
      id: cmdId,
      decision_id: decisionId,
      event_id: eventId,
      device_id: deviceId,
      actuator_id: actuator.id,
      action,
      requested_at: now,
      acknowledged: false,
      acknowledgement_note: `${actuator.name} reported a hardware/relay fault.`,
      is_simulated: true,
      status: "BLOCKED_FAULTY"
    };
  }
  if (actuator.fault_mode === "UNRESPONSIVE") {
    actuator.last_acknowledged = false;
    return {
      id: cmdId,
      decision_id: decisionId,
      event_id: eventId,
      device_id: deviceId,
      actuator_id: actuator.id,
      action,
      requested_at: now,
      acknowledged: false,
      acknowledgement_note: `${actuator.name} did not respond within timeout window.`,
      is_simulated: true,
      status: "UNRESPONSIVE"
    };
  }
  if (actuator.fault_mode === "COMMAND_NOT_ACKNOWLEDGED") {
    actuator.last_acknowledged = false;
    return {
      id: cmdId,
      decision_id: decisionId,
      event_id: eventId,
      device_id: deviceId,
      actuator_id: actuator.id,
      action,
      requested_at: now,
      acknowledged: false,
      acknowledgement_note: "Command dispatched, but acknowledgement packet was not received.",
      is_simulated: true,
      status: "FAILED_ACK"
    };
  }
  actuator.is_active = action === "ACTIVATE";
  actuator.last_acknowledged = true;
  return {
    id: cmdId,
    decision_id: decisionId,
    event_id: eventId,
    device_id: deviceId,
    actuator_id: actuator.id,
    action,
    requested_at: now,
    acknowledged: true,
    acknowledgement_note: `Simulated ${actuator.name} ${action === "ACTIVATE" ? "energized" : "de-energized"} and acknowledged.`,
    is_simulated: true,
    status: "EXECUTED"
  };
}
function snapshotValues(r) {
  return {
    temperature: r.temperature,
    humidity: r.humidity,
    gas_level: r.gas_level,
    air_quality: r.air_quality,
    motion: r.motion,
    light_level: r.light_level,
    sound_level: r.sound_level
  };
}
function createPendingVerification(command, beforeReading, healthRecords) {
  const expectedMap = {
    ventilation_fan: "Gradual decrease in temperature and/or raw MQ-2/MQ-135 ADC counts.",
    cooling_system: "Steady reduction in ambient temperature toward nominal range.",
    lighting: "LDR digital light state transitions from dark (false) to bright (true).",
    alarm: "Alarm relay acknowledged; operator intervention awaited (no direct air-quality delta expected)."
  };
  const hasFaulty = healthRecords.some(
    (h) => h.health_status === "FAULTY" || h.health_status === "DISCONNECTED"
  );
  return {
    id: `ver-${crypto9.randomBytes(5).toString("hex")}`,
    command_id: command.id,
    decision_id: command.decision_id,
    event_id: command.event_id,
    actuator_id: command.actuator_id,
    started_at: command.requested_at,
    completed_at: null,
    elapsed_seconds: 0,
    expected_effect: expectedMap[command.actuator_id],
    before_readings: snapshotValues(beforeReading),
    after_readings: null,
    observed_deltas: {},
    sensor_health_during_check: hasFaulty ? "FAULTY" : "HEALTHY",
    outcome: "PENDING",
    failure_diagnosis: [],
    evidence_summary: command.acknowledged ? "Verification window open; monitoring gradual environmental delta." : `Command status is ${command.status}; evaluating failure diagnosis.`,
    is_simulated: command.is_simulated
  };
}
function finalizeVerification(verification, command, afterReading, actuator, healthRecords, elapsedSeconds) {
  const after = snapshotValues(afterReading);
  const before = verification.before_readings;
  const deltas = {};
  if (typeof before.temperature === "number" && typeof after.temperature === "number") {
    const d = after.temperature - before.temperature;
    deltas.temperature = `${d >= 0 ? "+" : ""}${d.toFixed(1)} \xB0C`;
  }
  if (typeof before.gas_level === "number" && typeof after.gas_level === "number") {
    const d = after.gas_level - before.gas_level;
    deltas.gas_level = `${d >= 0 ? "+" : ""}${Math.round(d)} ADC`;
  }
  if (typeof before.air_quality === "number" && typeof after.air_quality === "number") {
    const d = after.air_quality - before.air_quality;
    deltas.air_quality = `${d >= 0 ? "+" : ""}${Math.round(d)} ADC`;
  }
  if (typeof before.light_level === "boolean" && typeof after.light_level === "boolean") {
    deltas.light_level = `${before.light_level ? "Bright" : "Dark"} -> ${after.light_level ? "Bright" : "Dark"}`;
  }
  const faultySensors = healthRecords.filter(
    (h) => h.health_status === "FAULTY" || h.health_status === "DISCONNECTED" || h.health_status === "STALE"
  );
  const sensorHealthState = faultySensors.length > 0 ? "FAULTY" : healthRecords.some((h) => h.health_status === "DEGRADED") ? "DEGRADED" : "HEALTHY";
  const diagnosis = [];
  let outcome = "VERIFICATION_INCONCLUSIVE";
  let summary = "";
  if (!command.is_simulated && command.status === "SIMULATION_ONLY_HOLD") {
    outcome = "VERIFICATION_INCONCLUSIVE";
    diagnosis.push("No physical hardware actuator controller linked in Hardware Mode.");
    summary = "Physical command held; verification marked inconclusive rather than fabricated.";
  } else if (command.status === "BLOCKED_NOT_INSTALLED") {
    outcome = "RESPONSE_FAILED";
    diagnosis.push("Actuator not installed.");
    summary = `${actuator?.name ?? command.actuator_id} could not execute because it is not installed.`;
  } else if (command.status === "BLOCKED_FAULTY") {
    outcome = "RESPONSE_FAILED";
    diagnosis.push("Actuator malfunction (fault injected/reported).");
    summary = `${actuator?.name ?? command.actuator_id} failed execution due to a reported actuator fault.`;
  } else if (command.status === "FAILED_ACK") {
    outcome = "VERIFICATION_INCONCLUSIVE";
    diagnosis.push("Command not acknowledged \u2014 cannot confirm whether physical/simulated action started.");
    summary = "Command acknowledgement missing; outcome is inconclusive pending actuator telemetry.";
  } else if (command.status === "UNRESPONSIVE") {
    outcome = "RESPONSE_FAILED";
    diagnosis.push("Actuator unresponsive during command window.");
    diagnosis.push("Possible communication timeout or stuck relay.");
    summary = `${actuator?.name ?? command.actuator_id} remained unresponsive.`;
  } else if (faultySensors.length > 0) {
    outcome = "VERIFICATION_INCONCLUSIVE";
    diagnosis.push(`Sensor malfunction during verification: ${faultySensors.map((s) => s.sensor_key).join(", ")}.`);
    summary = "Actuator executed, but faulty sensor(s) prevent confirming true environmental change.";
  } else if (command.actuator_id === "alarm") {
    outcome = "SUCCESSFULLY_VERIFIED";
    summary = "Safety alarm acknowledgement verified. Operator response remains required to resolve hazard.";
  } else if (command.actuator_id === "lighting") {
    if (after.light_level === true) {
      outcome = "SUCCESSFULLY_VERIFIED";
      summary = "LDR digital state transitioned to bright (true) after lighting command.";
    } else {
      outcome = "RESPONSE_FAILED";
      diagnosis.push("Environmental conditions remain unresolved (LDR still reports dark).");
      diagnosis.push("Inspect lighting relay or LDR orientation.");
      summary = "Lighting command acknowledged but LDR remained dark.";
    }
  } else {
    const tDelta = typeof before.temperature === "number" && typeof after.temperature === "number" ? after.temperature - before.temperature : 0;
    const gDelta = typeof before.gas_level === "number" && typeof after.gas_level === "number" ? after.gas_level - before.gas_level : 0;
    const aqDelta = typeof before.air_quality === "number" && typeof after.air_quality === "number" ? after.air_quality - before.air_quality : 0;
    if (tDelta <= -1.2 || gDelta <= -240 || aqDelta <= -240) {
      outcome = "SUCCESSFULLY_VERIFIED";
      summary = `Observed expected gradual recovery (${Object.entries(deltas).map(([k, v]) => `${k} ${v}`).join(", ")}) over ${elapsedSeconds}s.`;
    } else if (tDelta <= -0.4 || gDelta <= -90 || aqDelta <= -90) {
      outcome = "PARTIALLY_SUCCESSFUL";
      diagnosis.push("Insufficient response time for full return to nominal baseline.");
      summary = `Partial improvement measured (${Object.entries(deltas).map(([k, v]) => `${k} ${v}`).join(", ")}). Continuing to monitor.`;
    } else if (elapsedSeconds < 4) {
      outcome = "VERIFICATION_INCONCLUSIVE";
      diagnosis.push("Insufficient response time elapsed since command dispatch.");
      summary = "Elapsed window too short to rule out lag; keeping verification inconclusive.";
    } else {
      outcome = "RESPONSE_FAILED";
      diagnosis.push("Environmental conditions remain unresolved after actuator window.");
      diagnosis.push("Response may be insufficient or inappropriate for the active source load.");
      summary = `No meaningful recovery measured after ${elapsedSeconds}s (${Object.entries(deltas).map(([k, v]) => `${k} ${v}`).join(", ")}).`;
    }
  }
  return {
    ...verification,
    completed_at: (/* @__PURE__ */ new Date()).toISOString(),
    elapsed_seconds: elapsedSeconds,
    after_readings: after,
    observed_deltas: deltas,
    sensor_health_during_check: sensorHealthState,
    outcome,
    failure_diagnosis: diagnosis,
    evidence_summary: summary
  };
}

// server/services/pipelineService.ts
var XiotPipelineService = class {
  constructor() {
    this.simAdapter = new SimulationDataAdapter();
    this.hwAdapter = new HardwareDataAdapter();
    this.notifier = new NotificationEngine();
    this.model = getEnvironmentalModel();
    this.simTimer = null;
    this.hwTimer = null;
    this.latestTelemetry = null;
    this.latestHealth = [];
    this.latestPrediction = null;
    this.latestExplanation = null;
    this.latestDecision = null;
    this.activeVerification = null;
    this.activeVerificationTicks = 0;
    const initialReading = this.simAdapter.generateReading(xiotStore.db.actuators);
    this.processTelemetry(initialReading, false);
    this.startLoops();
  }
  startLoops() {
    this.restartSimulationTimer();
    this.restartHardwareTimer();
  }
  stopLoops() {
    if (this.simTimer) clearInterval(this.simTimer);
    if (this.hwTimer) clearInterval(this.hwTimer);
    this.simTimer = null;
    this.hwTimer = null;
  }
  restartSimulationTimer() {
    if (this.simTimer) clearInterval(this.simTimer);
    const intervalMs = Math.max(1e3, xiotStore.db.system_configurations.simulation_interval_ms || 2e3);
    this.simTimer = setInterval(() => {
      if (xiotStore.db.system_configurations.operating_mode === "simulation" && this.simAdapter.isRunning()) {
        this.runSimulationTick();
      }
    }, intervalMs);
  }
  restartHardwareTimer() {
    if (this.hwTimer) clearInterval(this.hwTimer);
    const intervalMs = Math.max(1500, xiotStore.db.system_configurations.hardware_poll_interval_ms || 2500);
    this.hwTimer = setInterval(async () => {
      if (xiotStore.db.system_configurations.operating_mode === "hardware") {
        const hwCfg = this.hwAdapter.getConfig();
        if (hwCfg.apiUrl) {
          const { reading } = await this.hwAdapter.pollExternalApi();
          if (reading) {
            this.processTelemetry(reading, true);
          }
        }
        const status = this.hwAdapter.getStatus(xiotStore.db.system_configurations.stale_data_threshold_seconds);
        if (status.connection_state === "DISCONNECTED" || status.connection_state === "STALE_DATA") {
          const notifs = this.notifier.maybeEmit({
            trigger_type: "HARDWARE_DISCONNECTED",
            severity: "WARNING",
            subject: `Hardware Status: ${status.connection_state}`,
            message: status.last_error || `ESP32 device ${status.device_id} is ${status.connection_state}.`,
            event_id: null,
            dedupeKey: `hw-${status.connection_state}`,
            config: xiotStore.db.system_configurations
          });
          if (notifs.length) {
            xiotStore.db.notifications.push(...notifs);
            xiotStore.scheduleSave();
          }
        }
      }
    }, intervalMs);
  }
  runSimulationTick() {
    const reading = this.simAdapter.generateReading(xiotStore.db.actuators);
    this.processTelemetry(reading, true);
    return reading;
  }
  processTelemetry(reading, allowAutoActions) {
    const cfg = xiotStore.db.system_configurations;
    const dev = xiotStore.db.devices.find((d) => d.id === reading.device_id);
    if (dev) dev.last_seen_at = reading.timestamp;
    const history = xiotStore.db.telemetry_readings.filter((r) => r.source === reading.source);
    xiotStore.db.telemetry_readings.push(reading);
    if (xiotStore.db.telemetry_readings.length > 160) {
      xiotStore.db.telemetry_readings = xiotStore.db.telemetry_readings.slice(-160);
    }
    this.latestTelemetry = reading;
    const health = assessSensorHealth(reading, history, cfg.stale_data_threshold_seconds);
    this.latestHealth = health;
    xiotStore.db.sensor_health_records.push(...health);
    if (xiotStore.db.sensor_health_records.length > 140) {
      xiotStore.db.sensor_health_records = xiotStore.db.sensor_health_records.slice(-140);
    }
    const prediction = this.model.predict(reading, health);
    this.latestPrediction = prediction;
    xiotStore.db.ml_predictions.push(prediction);
    if (xiotStore.db.ml_predictions.length > 80) {
      xiotStore.db.ml_predictions = xiotStore.db.ml_predictions.slice(-80);
    }
    const explanation = explainPredictionWithShap(this.model, reading, prediction, health);
    this.latestExplanation = explanation;
    xiotStore.db.shap_explanations.push(explanation);
    if (xiotStore.db.shap_explanations.length > 60) {
      xiotStore.db.shap_explanations = xiotStore.db.shap_explanations.slice(-60);
    }
    if (this.activeVerification && this.activeVerification.outcome === "PENDING") {
      this.activeVerificationTicks += 1;
      const elapsedSec = Math.max(
        1,
        Math.round((Date.parse(reading.timestamp) - Date.parse(this.activeVerification.started_at)) / 1e3)
      );
      const cmd = xiotStore.db.actuator_commands.find((c) => c.id === this.activeVerification?.command_id);
      const act = xiotStore.db.actuators.find((a) => a.id === this.activeVerification?.actuator_id);
      const shouldFinalize = !cmd || cmd.status !== "EXECUTED" || cmd.actuator_id === "alarm" || cmd.actuator_id === "lighting" || this.activeVerificationTicks >= 4;
      if (shouldFinalize && cmd) {
        const finalized = finalizeVerification(
          this.activeVerification,
          cmd,
          reading,
          act,
          health,
          elapsedSec
        );
        const idx = xiotStore.db.response_verifications.findIndex((v) => v.id === finalized.id);
        if (idx >= 0) xiotStore.db.response_verifications[idx] = finalized;
        this.activeVerification = null;
        this.activeVerificationTicks = 0;
        const linkedEvt = xiotStore.db.environmental_events.find((e) => e.id === finalized.event_id);
        if (linkedEvt) {
          linkedEvt.verification_outcome = finalized.outcome;
          linkedEvt.final_status = finalized.outcome === "SUCCESSFULLY_VERIFIED" ? "RESOLVED" : finalized.outcome === "RESPONSE_FAILED" ? "UNRESOLVED" : "DIAGNOSING";
        }
        if (finalized.outcome === "RESPONSE_FAILED") {
          const notifs = this.notifier.maybeEmit({
            trigger_type: "VERIFICATION_FAILED",
            severity: "CRITICAL",
            subject: `Response Verification Failed (${finalized.actuator_id})`,
            message: finalized.evidence_summary,
            event_id: finalized.event_id,
            dedupeKey: `ver-fail-${finalized.actuator_id}`,
            config: cfg
          });
          if (notifs.length) xiotStore.db.notifications.push(...notifs);
        }
      }
    }
    const historical = evaluateHistoricalReuse(reading, prediction.predicted_class, health, xiotStore.db.environmental_events, {
      thresholdRequired: cfg.historical_similarity_threshold,
      minSimilarityScore: cfg.historical_min_similarity_score,
      requireApprovalForGasHazard: cfg.require_approval_for_gas_hazard
    });
    const recentSameEvent = xiotStore.db.environmental_events.filter((e) => e.source === reading.source && e.event_type === prediction.predicted_class).at(-1);
    const shouldCreateEvent = prediction.predicted_class !== "NORMAL" && (!recentSameEvent || Date.parse(reading.timestamp) - Date.parse(recentSameEvent.timestamp) > 25e3);
    let activeEventId = recentSameEvent?.id ?? `evt-${crypto10.randomBytes(4).toString("hex")}`;
    let activeEvent = recentSameEvent;
    if (shouldCreateEvent) {
      const avgHealth = Math.round(health.reduce((s, h) => s + h.reliability_score, 0) / health.length);
      activeEvent = {
        id: `evt-${crypto10.randomBytes(4).toString("hex")}`,
        device_id: reading.device_id,
        source: reading.source,
        event_type: prediction.predicted_class,
        timestamp: reading.timestamp,
        telemetry_snapshot: reading,
        sensor_health_avg: avgHealth,
        prediction_confidence: prediction.confidence,
        shap_top_feature: explanation.contributions[0]?.feature ?? "temperature",
        recommended_response: "Pending Decision Evaluation",
        executed_response: "NONE",
        verification_outcome: "PENDING",
        final_status: "ACTIVE",
        notes: explanation.explanation_text
      };
      activeEventId = activeEvent.id;
      xiotStore.db.environmental_events.push(activeEvent);
      for (const m of historical.matches.slice(0, 5)) {
        xiotStore.db.historical_event_matches.push({
          id: `hm-${crypto10.randomBytes(4).toString("hex")}`,
          event_id: activeEvent.id,
          matched_event_id: m.event_id,
          similarity_score: m.similarity_score,
          created_at: reading.timestamp
        });
      }
    }
    const decision = evaluateAutonomousDecision({
      eventId: activeEventId,
      telemetryId: reading.id,
      prediction,
      healthRecords: health,
      historical,
      actuators: xiotStore.db.actuators,
      policies: xiotStore.db.response_policies,
      requireApprovalForGasHazard: cfg.require_approval_for_gas_hazard
    });
    this.latestDecision = decision;
    if (activeEvent) {
      activeEvent.recommended_response = decision.selected_action_label;
      if (decision.requires_human_approval && activeEvent.final_status === "ACTIVE") {
        activeEvent.final_status = "AWAITING_APPROVAL";
      }
    }
    if (prediction.predicted_class !== "NORMAL" || xiotStore.db.autonomous_decisions.length < 3) {
      xiotStore.db.autonomous_decisions.push(decision);
    }
    if (allowAutoActions && shouldCreateEvent && reading.source === "simulation" && cfg.auto_execute_safe_policies && !decision.requires_human_approval && decision.selected_actuator && !this.activeVerification) {
      this.executeActuatorAction({
        actuatorId: decision.selected_actuator,
        action: "ACTIVATE",
        decisionId: decision.id,
        eventId: decision.event_id
      });
    }
    if (prediction.predicted_class === "FIRE_SUSPECTED" || prediction.predicted_class === "CRITICAL_ENVIRONMENT" || prediction.predicted_class === "GAS_HAZARD") {
      const notifs = this.notifier.maybeEmit({
        trigger_type: "CRITICAL_ENVIRONMENT",
        severity: "CRITICAL",
        subject: `Critical Environmental Alert: ${prediction.predicted_class}`,
        message: `${explanation.explanation_text} Decision: ${decision.selected_action_label}.`,
        event_id: activeEventId,
        dedupeKey: `env-${prediction.predicted_class}`,
        config: cfg
      });
      if (notifs.length) xiotStore.db.notifications.push(...notifs);
    }
    const faultySensors = health.filter((h) => h.health_status === "FAULTY" || h.health_status === "DISCONNECTED");
    if (faultySensors.length > 0) {
      const notifs = this.notifier.maybeEmit({
        trigger_type: "SERIOUS_SENSOR_FAULT",
        severity: "WARNING",
        subject: `Sensor Integrity Fault: ${faultySensors.map((s) => s.sensor_key).join(", ")}`,
        message: faultySensors.map((s) => `${s.sensor_key}: ${s.detected_fault ?? s.health_status}`).join(" | "),
        event_id: activeEventId,
        dedupeKey: `fault-${faultySensors.map((s) => s.sensor_key).sort().join("-")}`,
        config: cfg
      });
      if (notifs.length) xiotStore.db.notifications.push(...notifs);
    }
    if (prediction.predicted_class === "NORMAL" && !this.activeVerification) {
      for (const act of xiotStore.db.actuators) {
        if (act.id === "alarm" && act.is_active) {
          act.is_active = false;
        }
      }
    }
    xiotStore.scheduleSave();
    return { reading, health, prediction, explanation, decision };
  }
  executeActuatorAction(params) {
    const actuator = xiotStore.db.actuators.find((a) => a.id === params.actuatorId);
    if (!actuator) {
      throw new Error(`Unknown actuator: ${params.actuatorId}`);
    }
    const mode = xiotStore.db.system_configurations.operating_mode;
    const isSimulated = mode === "simulation";
    const decisionId = params.decisionId ?? this.latestDecision?.id ?? "manual";
    const eventId = params.eventId ?? this.latestDecision?.event_id ?? "manual";
    const deviceId = this.latestTelemetry?.device_id ?? (isSimulated ? "sim_node_01" : xiotStore.db.system_configurations.hardware_device_id);
    const command = issueActuatorCommand({
      decisionId,
      eventId,
      deviceId,
      actuator,
      action: params.action,
      isSimulated
    });
    xiotStore.db.actuator_commands.push(command);
    if (this.latestDecision && this.latestDecision.id === decisionId) {
      this.latestDecision.executed = command.status === "EXECUTED";
      this.latestDecision.command_id = command.id;
    }
    const linkedEvt = xiotStore.db.environmental_events.find((e) => e.id === eventId);
    if (linkedEvt) {
      linkedEvt.executed_response = params.actuatorId;
    }
    let verification = null;
    if (this.latestTelemetry && params.action === "ACTIVATE") {
      verification = createPendingVerification(command, this.latestTelemetry, this.latestHealth);
      if (command.status !== "EXECUTED") {
        verification = finalizeVerification(
          verification,
          command,
          this.latestTelemetry,
          actuator,
          this.latestHealth,
          1
        );
        if (linkedEvt) {
          linkedEvt.verification_outcome = verification.outcome;
          linkedEvt.final_status = verification.outcome === "RESPONSE_FAILED" ? "UNRESOLVED" : "DIAGNOSING";
        }
      } else {
        this.activeVerification = verification;
        this.activeVerificationTicks = 0;
      }
      xiotStore.db.response_verifications.push(verification);
    }
    xiotStore.scheduleSave();
    return { command, verification, actuator };
  }
  evaluateDecisionNow() {
    if (!this.latestTelemetry) {
      return null;
    }
    const result = this.processTelemetry(this.latestTelemetry, false);
    return result.decision;
  }
  approveLatestDecision(approved) {
    if (!this.latestDecision) return null;
    this.latestDecision.approval_status = approved ? "APPROVED" : "REJECTED";
    const linkedEvt = xiotStore.db.environmental_events.find((e) => e.id === this.latestDecision?.event_id);
    if (approved && this.latestDecision.selected_actuator) {
      const exec = this.executeActuatorAction({
        actuatorId: this.latestDecision.selected_actuator,
        action: "ACTIVATE",
        decisionId: this.latestDecision.id,
        eventId: this.latestDecision.event_id
      });
      if (linkedEvt) linkedEvt.executed_response = this.latestDecision.selected_actuator;
      xiotStore.scheduleSave();
      return { decision: this.latestDecision, ...exec };
    }
    if (linkedEvt) linkedEvt.final_status = "RESOLVED";
    xiotStore.scheduleSave();
    return { decision: this.latestDecision };
  }
  async generateReportForLatest(eventId) {
    const event = (eventId ? xiotStore.db.environmental_events.find((e) => e.id === eventId) : null) ?? xiotStore.db.environmental_events.at(-1);
    const telemetry = this.latestTelemetry ?? event?.telemetry_snapshot;
    if (!event || !telemetry) {
      throw new Error("No telemetry or event available to generate a report.");
    }
    const command = xiotStore.db.actuator_commands.filter((c) => c.event_id === event.id).at(-1) ?? xiotStore.db.actuator_commands.at(-1) ?? null;
    const verification = xiotStore.db.response_verifications.filter((v) => v.event_id === event.id).at(-1) ?? xiotStore.db.response_verifications.at(-1) ?? null;
    const decision = xiotStore.db.autonomous_decisions.filter((d) => d.event_id === event.id).at(-1) ?? this.latestDecision;
    const report = await generateIncidentReport({
      event,
      telemetry,
      healthRecords: this.latestHealth,
      prediction: this.latestPrediction,
      explanation: this.latestExplanation,
      decision,
      command,
      verification
    });
    xiotStore.db.incident_reports.push(report);
    xiotStore.saveNow();
    return report;
  }
  setOperatingMode(mode) {
    xiotStore.db.system_configurations.operating_mode = mode;
    if (mode === "hardware") {
      const hwStatus = this.hwAdapter.getStatus(xiotStore.db.system_configurations.stale_data_threshold_seconds);
      if (!hwStatus.latest_telemetry) {
        this.latestTelemetry = null;
        this.latestHealth = [];
        this.latestPrediction = null;
        this.latestExplanation = null;
        this.latestDecision = null;
      } else {
        this.processTelemetry(hwStatus.latest_telemetry, false);
      }
    } else {
      const reading = this.simAdapter.generateReading(xiotStore.db.actuators);
      this.processTelemetry(reading, false);
    }
    xiotStore.scheduleSave();
  }
  updateConfig(partial) {
    const cfg = xiotStore.db.system_configurations;
    const prevMode = cfg.operating_mode;
    const prevSimInterval = cfg.simulation_interval_ms;
    const prevHwInterval = cfg.hardware_poll_interval_ms;
    Object.assign(cfg, {
      ...partial,
      simulation_interval_ms: Math.max(1e3, Number(partial.simulation_interval_ms ?? cfg.simulation_interval_ms)),
      historical_similarity_threshold: Math.max(
        1,
        Math.min(50, Math.round(Number(partial.historical_similarity_threshold ?? cfg.historical_similarity_threshold)))
      ),
      historical_min_similarity_score: Math.max(
        0.3,
        Math.min(0.99, Number(partial.historical_min_similarity_score ?? cfg.historical_min_similarity_score))
      ),
      notification_cooldown_seconds: Math.max(
        5,
        Math.min(3600, Math.round(Number(partial.notification_cooldown_seconds ?? cfg.notification_cooldown_seconds)))
      ),
      stale_data_threshold_seconds: Math.max(
        5,
        Math.min(300, Math.round(Number(partial.stale_data_threshold_seconds ?? cfg.stale_data_threshold_seconds)))
      )
    });
    if (partial.operating_mode && partial.operating_mode !== prevMode) {
      this.setOperatingMode(partial.operating_mode);
    }
    if (cfg.simulation_interval_ms !== prevSimInterval) {
      this.restartSimulationTimer();
    }
    if (cfg.hardware_poll_interval_ms !== prevHwInterval) {
      this.restartHardwareTimer();
    }
    xiotStore.saveNow();
    return cfg;
  }
  updateEnvironment(partial) {
    const env = this.simAdapter.updateEnvironment(partial);
    if (xiotStore.db.system_configurations.operating_mode === "simulation") {
      this.runSimulationTick();
    }
    return env;
  }
  setSensorFault(sensor, faultMode) {
    this.simAdapter.setSensorFault(sensor, faultMode);
    if (xiotStore.db.system_configurations.operating_mode === "simulation") {
      this.runSimulationTick();
    }
  }
  setActuatorFault(actuatorId, faultMode) {
    const actuator = xiotStore.db.actuators.find((a) => a.id === actuatorId);
    if (!actuator) throw new Error(`Unknown actuator: ${actuatorId}`);
    applyActuatorFaultMode(actuator, faultMode);
    xiotStore.saveNow();
    return actuator;
  }
  applyPreset(presetId) {
    const preset = this.simAdapter.applyPreset(presetId);
    if (!preset) return null;
    for (const act of xiotStore.db.actuators) {
      act.is_active = false;
    }
    this.activeVerification = null;
    this.activeVerificationTicks = 0;
    if (xiotStore.db.system_configurations.operating_mode === "simulation") {
      xiotStore.db.telemetry_readings = xiotStore.db.telemetry_readings.filter((r) => r.source !== "simulation");
      this.runSimulationTick();
    }
    return preset;
  }
  resetSimulation() {
    this.simAdapter.resetAll();
    xiotStore.resetRuntimeData();
    this.activeVerification = null;
    this.activeVerificationTicks = 0;
    this.notifier.clearCooldowns();
    const reading = this.simAdapter.generateReading(xiotStore.db.actuators);
    this.processTelemetry(reading, false);
  }
  getPresets() {
    return SIMULATION_PRESETS;
  }
  getSnapshot() {
    const cfg = xiotStore.db.system_configurations;
    const mode = cfg.operating_mode;
    const hwStatus = this.hwAdapter.getStatus(cfg.stale_data_threshold_seconds);
    const telemetryHistory = mode === "hardware" ? this.hwAdapter.getHistory(cfg.hardware_device_id, 60) : xiotStore.db.telemetry_readings.filter((r) => r.source === "simulation").slice(-60);
    return {
      mode,
      simulation: this.simAdapter.getStatus(),
      hardware: hwStatus,
      latest_telemetry: mode === "hardware" ? hwStatus.latest_telemetry : this.latestTelemetry,
      telemetry_history: telemetryHistory,
      sensor_health: this.latestHealth,
      prediction: this.latestPrediction,
      explanation: this.latestExplanation,
      decision: this.latestDecision,
      actuators: xiotStore.db.actuators,
      recent_commands: xiotStore.db.actuator_commands.slice(-20).reverse(),
      verifications: xiotStore.db.response_verifications.slice(-20).reverse(),
      events: xiotStore.db.environmental_events.slice(-40).reverse(),
      policies: xiotStore.db.response_policies,
      reports: xiotStore.db.incident_reports.slice(-25).reverse(),
      notifications: xiotStore.db.notifications.slice(-30).reverse(),
      config: cfg,
      integrations: {
        gemini_configured: isGeminiConfigured(),
        hardware_api_configured: Boolean(process.env.HARDWARE_API_URL?.trim()),
        smtp_configured: Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim()),
        sms_configured: Boolean(process.env.TWILIO_ACCOUNT_SID?.trim()),
        ingest_key_configured: Boolean(process.env.INGEST_KEY?.trim()),
        read_key_configured: Boolean(process.env.READ_KEY?.trim())
      }
    };
  }
};
var pipelineService = new XiotPipelineService();

// server.ts
var app = express();
var PORT = Number(process.env.PORT || 3e3);
app.use(express.json({ limit: "1mb" }));
function checkOptionalApiKey(req, envVarName) {
  const expected = process.env[envVarName]?.trim();
  if (!expected) return true;
  const provided = String(req.headers["x-api-key"] || "").trim();
  return provided === expected;
}
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "xiot-intelligence-api", mode: xiotStore.db.system_configurations.operating_mode });
});
app.get("/api/snapshot", (_req, res) => {
  res.json(pipelineService.getSnapshot());
});
app.patch("/api/mode", (req, res) => {
  const mode = req.body?.mode;
  if (mode !== "simulation" && mode !== "hardware") {
    return res.status(400).json({ error: 'mode must be "simulation" or "hardware".' });
  }
  pipelineService.setOperatingMode(mode);
  res.json(pipelineService.getSnapshot());
});
app.post("/api/telemetry/ingest", (req, res) => {
  if (!checkOptionalApiKey(req, "INGEST_KEY")) {
    return res.status(401).json({ error: "Unauthorized: invalid or missing x-api-key." });
  }
  const result = pipelineService.hwAdapter.ingestPush(req.body);
  if (!result.valid || !result.normalized) {
    return res.status(400).json({ error: "Invalid telemetry payload.", details: result.errors });
  }
  const processed = xiotStore.db.system_configurations.operating_mode === "hardware" ? pipelineService.processTelemetry(result.normalized, false) : null;
  res.status(201).json({
    ingested: result.normalized,
    warnings: result.errors,
    pipeline_executed: Boolean(processed)
  });
});
app.get("/api/telemetry/latest", (req, res) => {
  const deviceId = typeof req.query.device_id === "string" ? req.query.device_id : void 0;
  const source = req.query.source;
  if (source === "hardware") {
    if (!checkOptionalApiKey(req, "READ_KEY")) {
      return res.status(401).json({ error: "Unauthorized: invalid or missing x-api-key." });
    }
    const latest = pipelineService.hwAdapter.getLatest(deviceId);
    if (!latest) return res.status(404).json({ error: "No hardware telemetry received yet." });
    return res.json(latest);
  }
  const snap = pipelineService.getSnapshot();
  if (!snap.latest_telemetry) return res.status(404).json({ error: "No telemetry available." });
  res.json(snap.latest_telemetry);
});
app.get("/api/telemetry/history", (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
  const deviceId = typeof req.query.device_id === "string" ? req.query.device_id : void 0;
  const source = req.query.source;
  if (source === "hardware") {
    if (!checkOptionalApiKey(req, "READ_KEY")) {
      return res.status(401).json({ error: "Unauthorized: invalid or missing x-api-key." });
    }
    return res.json(pipelineService.hwAdapter.getHistory(deviceId, limit));
  }
  const list = xiotStore.db.telemetry_readings.filter((r) => !deviceId || r.device_id === deviceId).slice(-limit);
  res.json(list);
});
app.post("/api/hardware/telemetry", (req, res) => {
  if (!checkOptionalApiKey(req, "INGEST_KEY")) {
    return res.status(401).json({ error: "Unauthorized: invalid or missing x-api-key." });
  }
  const result = pipelineService.hwAdapter.ingestPush(req.body);
  if (!result.valid || !result.normalized) {
    return res.status(400).json({ error: "Invalid ESP32 payload.", details: result.errors });
  }
  if (xiotStore.db.system_configurations.operating_mode === "hardware") {
    pipelineService.processTelemetry(result.normalized, false);
  }
  res.status(201).json({ ok: true, reading: result.normalized, warnings: result.errors });
});
app.get("/api/hardware/status", (_req, res) => {
  res.json(pipelineService.hwAdapter.getStatus(xiotStore.db.system_configurations.stale_data_threshold_seconds));
});
app.post("/api/simulation/start", (_req, res) => {
  pipelineService.simAdapter.start();
  res.json(pipelineService.getSnapshot());
});
app.post("/api/simulation/pause", (_req, res) => {
  pipelineService.simAdapter.pause();
  res.json(pipelineService.getSnapshot());
});
app.post("/api/simulation/tick", (_req, res) => {
  pipelineService.runSimulationTick();
  res.json(pipelineService.getSnapshot());
});
app.post("/api/simulation/reset", (_req, res) => {
  pipelineService.resetSimulation();
  res.json(pipelineService.getSnapshot());
});
app.post("/api/simulation/reset-environment", (_req, res) => {
  pipelineService.simAdapter.resetEnvironment();
  if (xiotStore.db.system_configurations.operating_mode === "simulation") {
    pipelineService.runSimulationTick();
  }
  res.json(pipelineService.getSnapshot());
});
app.patch("/api/simulation/environment", (req, res) => {
  pipelineService.updateEnvironment(req.body ?? {});
  res.json(pipelineService.getSnapshot());
});
app.patch("/api/simulation/sensor-fault", (req, res) => {
  const sensor = req.body?.sensor;
  const faultMode = req.body?.fault_mode;
  if (!sensor || !faultMode) {
    return res.status(400).json({ error: "sensor and fault_mode are required." });
  }
  pipelineService.setSensorFault(sensor, faultMode);
  res.json(pipelineService.getSnapshot());
});
app.patch("/api/simulation/actuator-fault", (req, res) => {
  const actuatorId = req.body?.actuator_id;
  const faultMode = req.body?.fault_mode;
  if (!actuatorId || !faultMode) {
    return res.status(400).json({ error: "actuator_id and fault_mode are required." });
  }
  try {
    pipelineService.setActuatorFault(actuatorId, faultMode);
    res.json(pipelineService.getSnapshot());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to update actuator fault." });
  }
});
app.get("/api/simulation/presets", (_req, res) => {
  res.json(pipelineService.getPresets());
});
app.post("/api/simulation/preset", (req, res) => {
  const presetId = req.body?.preset_id;
  const preset = pipelineService.applyPreset(presetId);
  if (!preset) {
    return res.status(400).json({ error: `Unknown preset: ${presetId}` });
  }
  res.json(pipelineService.getSnapshot());
});
app.get("/api/intelligence/metrics", (_req, res) => {
  res.json(pipelineService.model.evaluation);
});
app.get("/api/intelligence/latest", (_req, res) => {
  const snap = pipelineService.getSnapshot();
  res.json({
    prediction: snap.prediction,
    explanation: snap.explanation,
    sensor_health: snap.sensor_health
  });
});
app.get("/api/intelligence/explanation", (_req, res) => {
  res.json({
    latest: pipelineService.getSnapshot().explanation,
    history: xiotStore.db.shap_explanations.slice(-20).reverse()
  });
});
app.post("/api/intelligence/predict", (_req, res) => {
  const snap = pipelineService.getSnapshot();
  if (!snap.latest_telemetry) {
    return res.status(400).json({ error: "No telemetry reading available to classify." });
  }
  const processed = pipelineService.processTelemetry(snap.latest_telemetry, false);
  res.json(processed);
});
app.get("/api/events", (_req, res) => {
  res.json(xiotStore.db.environmental_events.slice(-60).reverse());
});
app.get("/api/events/similar", (_req, res) => {
  const snap = pipelineService.getSnapshot();
  res.json(snap.decision?.historical_evaluation ?? null);
});
app.get("/api/policies", (_req, res) => {
  res.json(xiotStore.db.response_policies);
});
app.post("/api/decisions/evaluate", (_req, res) => {
  const decision = pipelineService.evaluateDecisionNow();
  if (!decision) return res.status(400).json({ error: "No telemetry available for decision evaluation." });
  res.json(pipelineService.getSnapshot());
});
app.post("/api/decisions/approve", (req, res) => {
  const approved = Boolean(req.body?.approved);
  const result = pipelineService.approveLatestDecision(approved);
  if (!result) return res.status(400).json({ error: "No pending decision to approve." });
  res.json(pipelineService.getSnapshot());
});
app.get("/api/actuators/status", (_req, res) => {
  res.json({
    actuators: xiotStore.db.actuators,
    commands: xiotStore.db.actuator_commands.slice(-25).reverse()
  });
});
app.post("/api/actuators/command", (req, res) => {
  const actuatorId = req.body?.actuator_id;
  const action = req.body?.action || "ACTIVATE";
  if (!actuatorId) {
    return res.status(400).json({ error: "actuator_id is required." });
  }
  try {
    pipelineService.executeActuatorAction({ actuatorId, action });
    res.json(pipelineService.getSnapshot());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Command failed." });
  }
});
app.get("/api/verification/latest", (_req, res) => {
  res.json(xiotStore.db.response_verifications.slice(-25).reverse());
});
app.get("/api/reports", (_req, res) => {
  res.json(xiotStore.db.incident_reports.slice(-40).reverse());
});
app.get("/api/reports/:id", (req, res) => {
  const found = xiotStore.db.incident_reports.find((r) => r.id === req.params.id);
  if (!found) return res.status(404).json({ error: "Report not found." });
  res.json(found);
});
app.post("/api/reports/generate", async (req, res) => {
  try {
    const eventId = typeof req.body?.event_id === "string" ? req.body.event_id : void 0;
    const report = await pipelineService.generateReportForLatest(eventId);
    res.status(201).json(report);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Failed to generate report." });
  }
});
app.get("/api/notifications", (_req, res) => {
  res.json(xiotStore.db.notifications.slice(-40).reverse());
});
app.post("/api/notifications/test", (req, res) => {
  const message = typeof req.body?.message === "string" && req.body.message.trim() ? req.body.message.trim() : "Operator test dispatch from XIoT System Configuration.";
  const records = pipelineService.notifier.maybeEmit({
    trigger_type: "TEST_DISPATCH",
    severity: "INFO",
    subject: "XIoT Test Notification",
    message,
    event_id: null,
    dedupeKey: `test-dispatch-${Date.now()}`,
    config: xiotStore.db.system_configurations
  });
  xiotStore.db.notifications.push(...records);
  xiotStore.saveNow();
  res.status(201).json(records);
});
app.get("/api/config", (_req, res) => {
  res.json(xiotStore.db.system_configurations);
});
app.patch("/api/config", (req, res) => {
  pipelineService.updateConfig(req.body ?? {});
  res.json(pipelineService.getSnapshot());
});
async function startServer() {
  if (process.env.NODE_ENV === "production") {
    const distDir = path2.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) return res.status(404).json({ error: "API route not found" });
      res.sendFile(path2.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`XIoT server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start XIoT server:", err);
  process.exit(1);
});
