import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEsp32Payload } from '../adapters/hardwareAdapter';
import { SimulationDataAdapter } from '../adapters/simulationAdapter';
import { makeDefaultDatabase } from '../db/store';
import { evaluateAutonomousDecision } from './decisionEngine';
import { evaluateHistoricalReuse } from './historicalIntelligence';
import { NotificationEngine } from './notificationEngine';
import { getEnvironmentalModel } from './randomForest';
import { assessSensorHealth } from './sensorHealth';
import { explainPredictionWithShap } from './shapExplainer';
import {
  applyActuatorFaultMode,
  createPendingVerification,
  finalizeVerification,
  issueActuatorCommand,
} from './verificationEngine';

test('Random Forest trains reproducibly across all 9 classes with high synthetic accuracy', () => {
  const model = getEnvironmentalModel();
  assert.equal(model.evaluation.classes.length, 9);
  assert.ok(model.evaluation.accuracy >= 0.85, `Expected synthetic accuracy >= 0.85, got ${model.evaluation.accuracy}`);
  assert.equal(model.evaluation.per_class.length, 9);
});

test('Tree-path SHAP contributions sum faithfully to predicted class probability', () => {
  const model = getEnvironmentalModel();
  const sim = new SimulationDataAdapter();
  sim.applyPreset('temperature_hazard');
  const reading = sim.generateReading();
  const health = assessSensorHealth(reading, []);
  const prediction = model.predict(reading, health);
  const explanation = explainPredictionWithShap(model, reading, prediction, health);

  const delta = Math.abs(explanation.reconstructed_probability - explanation.predicted_probability);
  assert.ok(delta < 0.01, `SHAP additivity drift too large: ${delta}`);
  assert.equal(prediction.predicted_class, 'TEMPERATURE_HAZARD');
  assert.equal(explanation.contributions[0].feature, 'temperature');
});

test('Sensor health engine flags disconnected, stuck, and biased readings accurately', () => {
  const sim = new SimulationDataAdapter();
  sim.setSensorFault('gas_level', 'DISCONNECTED');
  sim.setSensorFault('temperature', 'BIASED_HIGH');
  const r = sim.generateReading();
  const health = assessSensorHealth(r, []);

  const gasH = health.find((h) => h.sensor_key === 'gas_level')!;
  const tempH = health.find((h) => h.sensor_key === 'temperature')!;
  assert.equal(gasH.health_status, 'DISCONNECTED');
  assert.equal(gasH.reliability_score, 0);
  assert.equal(tempH.health_status, 'DEGRADED' === tempH.health_status ? 'DEGRADED' : 'FAULTY');
  assert.equal(tempH.detected_fault, 'BIASED_HIGH');

  // Stuck sensor check (5 identical readings)
  const sim2 = new SimulationDataAdapter();
  sim2.setSensorFault('humidity', 'STUCK');
  const hist = [];
  for (let i = 0; i < 6; i++) hist.push(sim2.generateReading());
  const stuckHealth = assessSensorHealth(hist[hist.length - 1], hist.slice(0, -1));
  const humH = stuckHealth.find((h) => h.sensor_key === 'humidity')!;
  assert.equal(humH.detected_fault, 'STUCK_SENSOR');
});

test('Hardware adapter validates ESP32 JSON strictly without coercing missing values to zero', () => {
  const invalid = normalizeEsp32Payload({ temperature: 25 });
  assert.equal(invalid.valid, false);

  const partial = normalizeEsp32Payload({
    device_id: 'esp32_01',
    temperature: null,
    humidity: 60.5,
    mq2: 1200,
    mq135: 900,
    ldr: true,
    pir: false,
    sound: false,
  });
  assert.equal(partial.valid, true);
  assert.equal(partial.normalized?.temperature, null);
  assert.equal(partial.normalized?.sensor_status.temperature, 'MISSING');
  assert.equal(partial.normalized?.gas_level, 1200);
});

test('Historical reuse passes for 8 verified TEMPERATURE_HAZARD events and blocks GAS_HAZARD', () => {
  const db = makeDefaultDatabase();
  const model = getEnvironmentalModel();
  const sim = new SimulationDataAdapter();

  // Temperature hazard reuse check
  sim.applyPreset('temperature_hazard');
  const tReading = sim.generateReading();
  const tHealth = assessSensorHealth(tReading, []);
  const tPred = model.predict(tReading, tHealth);
  const tHist = evaluateHistoricalReuse(tReading, tPred.predicted_class, tHealth, db.environmental_events, {
    thresholdRequired: 7,
    minSimilarityScore: 0.72,
    requireApprovalForGasHazard: true,
  });
  assert.equal(tHist.can_reuse, true);
  assert.equal(tHist.reusable_response, 'ventilation_fan');

  // Gas hazard must require human approval and never auto-reuse ventilation fan
  sim.applyPreset('gas_hazard');
  const gReading = sim.generateReading();
  const gHealth = assessSensorHealth(gReading, []);
  const gPred = model.predict(gReading, gHealth);
  const gHist = evaluateHistoricalReuse(gReading, gPred.predicted_class, gHealth, db.environmental_events, {
    thresholdRequired: 7,
    minSimilarityScore: 0.72,
    requireApprovalForGasHazard: true,
  });
  const gDecision = evaluateAutonomousDecision({
    eventId: 'evt-gas-test',
    telemetryId: gReading.id,
    prediction: gPred,
    healthRecords: gHealth,
    historical: gHist,
    actuators: db.actuators,
    policies: db.response_policies,
    requireApprovalForGasHazard: true,
  });
  assert.equal(gDecision.decision_mode, 'REQUEST_HUMAN_APPROVAL');
  assert.equal(gDecision.requires_human_approval, true);
  assert.equal(gDecision.selected_actuator, 'alarm');
});

test('Verification distinguishes failed uninstalled actuator from inconclusive unacknowledged command', () => {
  const db = makeDefaultDatabase();
  const sim = new SimulationDataAdapter();
  sim.applyPreset('temperature_hazard');
  const before = sim.generateReading();
  const health = assessSensorHealth(before, []);

  // Not installed -> RESPONSE_FAILED
  const fan = db.actuators.find((a) => a.id === 'ventilation_fan')!;
  applyActuatorFaultMode(fan, 'NOT_INSTALLED');
  const cmd1 = issueActuatorCommand({
    decisionId: 'd1',
    eventId: 'e1',
    deviceId: 'sim_node_01',
    actuator: fan,
    action: 'ACTIVATE',
    isSimulated: true,
  });
  const v1 = finalizeVerification(createPendingVerification(cmd1, before, health), cmd1, before, fan, health, 2);
  assert.equal(v1.outcome, 'RESPONSE_FAILED');

  // Command not ack -> VERIFICATION_INCONCLUSIVE
  applyActuatorFaultMode(fan, 'COMMAND_NOT_ACKNOWLEDGED');
  const cmd2 = issueActuatorCommand({
    decisionId: 'd2',
    eventId: 'e2',
    deviceId: 'sim_node_01',
    actuator: fan,
    action: 'ACTIVATE',
    isSimulated: true,
  });
  const v2 = finalizeVerification(createPendingVerification(cmd2, before, health), cmd2, before, fan, health, 2);
  assert.equal(v2.outcome, 'VERIFICATION_INCONCLUSIVE');
});

test('Notification engine suppresses duplicate alerts inside cooldown window', () => {
  const db = makeDefaultDatabase();
  const notifier = new NotificationEngine();
  const first = notifier.maybeEmit({
    trigger_type: 'CRITICAL_ENVIRONMENT',
    severity: 'CRITICAL',
    subject: 'Gas Alert',
    message: 'Test',
    event_id: 'e1',
    dedupeKey: 'env-GAS_HAZARD',
    config: db.system_configurations,
    nowMs: 10000,
  });
  const second = notifier.maybeEmit({
    trigger_type: 'CRITICAL_ENVIRONMENT',
    severity: 'CRITICAL',
    subject: 'Gas Alert',
    message: 'Test',
    event_id: 'e1',
    dedupeKey: 'env-GAS_HAZARD',
    config: db.system_configurations,
    nowMs: 12000,
  });
  assert.equal(first[0].delivery_status, 'SIMULATED_DISPATCH');
  assert.equal(second[0].delivery_status, 'SUPPRESSED_COOLDOWN');
});
