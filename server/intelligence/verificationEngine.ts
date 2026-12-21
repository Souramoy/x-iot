import crypto from 'crypto';
import type {
  ActuatorCommand,
  ActuatorFaultMode,
  ActuatorKey,
  ActuatorState,
  ResponseVerification,
  SensorHealthRecord,
  SensorKey,
  TelemetryReading,
  VerificationOutcome,
} from '../../shared/types';

export function applyActuatorFaultMode(actuator: ActuatorState, faultMode: ActuatorFaultMode): ActuatorState {
  actuator.fault_mode = faultMode;
  if (faultMode === 'NOT_INSTALLED') {
    actuator.installed = false;
    actuator.operational_status = 'NOT_INSTALLED';
    actuator.is_active = false;
  } else if (faultMode === 'FAULTY') {
    actuator.installed = true;
    actuator.operational_status = 'FAULTY';
    actuator.is_active = false;
  } else if (faultMode === 'UNRESPONSIVE') {
    actuator.installed = true;
    actuator.operational_status = 'UNRESPONSIVE';
  } else {
    actuator.installed = true;
    actuator.operational_status = 'OPERATIONAL';
  }
  return actuator;
}

export function issueActuatorCommand(params: {
  decisionId: string;
  eventId: string;
  deviceId: string;
  actuator: ActuatorState;
  action: 'ACTIVATE' | 'DEACTIVATE' | 'HOLD';
  isSimulated: boolean;
}): ActuatorCommand {
  const { decisionId, eventId, deviceId, actuator, action, isSimulated } = params;
  const now = new Date().toISOString();
  const cmdId = `cmd-${crypto.randomBytes(5).toString('hex')}`;

  actuator.last_command_at = now;
  actuator.last_command_id = cmdId;
  actuator.is_simulated = isSimulated;

  if (!isSimulated) {
    // Hardware mode must never fabricate physical actuation when no real actuator API is linked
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
      acknowledgement_note: 'No physical hardware actuator controller connected; simulated execution blocked for safety.',
      is_simulated: false,
      status: 'SIMULATION_ONLY_HOLD',
    };
  }

  if (!actuator.installed || actuator.fault_mode === 'NOT_INSTALLED') {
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
      status: 'BLOCKED_NOT_INSTALLED',
    };
  }

  if (actuator.fault_mode === 'FAULTY') {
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
      status: 'BLOCKED_FAULTY',
    };
  }

  if (actuator.fault_mode === 'UNRESPONSIVE') {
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
      status: 'UNRESPONSIVE',
    };
  }

  if (actuator.fault_mode === 'COMMAND_NOT_ACKNOWLEDGED') {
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
      acknowledgement_note: 'Command dispatched, but acknowledgement packet was not received.',
      is_simulated: true,
      status: 'FAILED_ACK',
    };
  }

  actuator.is_active = action === 'ACTIVATE';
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
    acknowledgement_note: `Simulated ${actuator.name} ${action === 'ACTIVATE' ? 'energized' : 'de-energized'} and acknowledged.`,
    is_simulated: true,
    status: 'EXECUTED',
  };
}

function snapshotValues(r: TelemetryReading): Record<SensorKey, number | boolean | null> {
  return {
    temperature: r.temperature,
    humidity: r.humidity,
    gas_level: r.gas_level,
    air_quality: r.air_quality,
    motion: r.motion,
    light_level: r.light_level,
    sound_level: r.sound_level,
  };
}

export function createPendingVerification(
  command: ActuatorCommand,
  beforeReading: TelemetryReading,
  healthRecords: SensorHealthRecord[]
): ResponseVerification {
  const expectedMap: Record<ActuatorKey, string> = {
    ventilation_fan: 'Gradual decrease in temperature and/or raw MQ-2/MQ-135 ADC counts.',
    cooling_system: 'Steady reduction in ambient temperature toward nominal range.',
    lighting: 'LDR digital light state transitions from dark (false) to bright (true).',
    alarm: 'Alarm relay acknowledged; operator intervention awaited (no direct air-quality delta expected).',
  };

  const hasFaulty = healthRecords.some(
    (h) => h.health_status === 'FAULTY' || h.health_status === 'DISCONNECTED'
  );

  return {
    id: `ver-${crypto.randomBytes(5).toString('hex')}`,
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
    sensor_health_during_check: hasFaulty ? 'FAULTY' : 'HEALTHY',
    outcome: 'PENDING',
    failure_diagnosis: [],
    evidence_summary: command.acknowledged
      ? 'Verification window open; monitoring gradual environmental delta.'
      : `Command status is ${command.status}; evaluating failure diagnosis.`,
    is_simulated: command.is_simulated,
  };
}

export function finalizeVerification(
  verification: ResponseVerification,
  command: ActuatorCommand,
  afterReading: TelemetryReading,
  actuator: ActuatorState | undefined,
  healthRecords: SensorHealthRecord[],
  elapsedSeconds: number
): ResponseVerification {
  const after = snapshotValues(afterReading);
  const before = verification.before_readings;
  const deltas: Record<string, string> = {};

  if (typeof before.temperature === 'number' && typeof after.temperature === 'number') {
    const d = after.temperature - before.temperature;
    deltas.temperature = `${d >= 0 ? '+' : ''}${d.toFixed(1)} °C`;
  }
  if (typeof before.gas_level === 'number' && typeof after.gas_level === 'number') {
    const d = after.gas_level - before.gas_level;
    deltas.gas_level = `${d >= 0 ? '+' : ''}${Math.round(d)} ADC`;
  }
  if (typeof before.air_quality === 'number' && typeof after.air_quality === 'number') {
    const d = after.air_quality - before.air_quality;
    deltas.air_quality = `${d >= 0 ? '+' : ''}${Math.round(d)} ADC`;
  }
  if (typeof before.light_level === 'boolean' && typeof after.light_level === 'boolean') {
    deltas.light_level = `${before.light_level ? 'Bright' : 'Dark'} -> ${after.light_level ? 'Bright' : 'Dark'}`;
  }

  const faultySensors = healthRecords.filter(
    (h) => h.health_status === 'FAULTY' || h.health_status === 'DISCONNECTED' || h.health_status === 'STALE'
  );
  const sensorHealthState =
    faultySensors.length > 0 ? 'FAULTY' : healthRecords.some((h) => h.health_status === 'DEGRADED') ? 'DEGRADED' : 'HEALTHY';

  const diagnosis: string[] = [];
  let outcome: VerificationOutcome = 'VERIFICATION_INCONCLUSIVE';
  let summary = '';

  // Immediate command / availability checks
  if (!command.is_simulated && command.status === 'SIMULATION_ONLY_HOLD') {
    outcome = 'VERIFICATION_INCONCLUSIVE';
    diagnosis.push('No physical hardware actuator controller linked in Hardware Mode.');
    summary = 'Physical command held; verification marked inconclusive rather than fabricated.';
  } else if (command.status === 'BLOCKED_NOT_INSTALLED') {
    outcome = 'RESPONSE_FAILED';
    diagnosis.push('Actuator not installed.');
    summary = `${actuator?.name ?? command.actuator_id} could not execute because it is not installed.`;
  } else if (command.status === 'BLOCKED_FAULTY') {
    outcome = 'RESPONSE_FAILED';
    diagnosis.push('Actuator malfunction (fault injected/reported).');
    summary = `${actuator?.name ?? command.actuator_id} failed execution due to a reported actuator fault.`;
  } else if (command.status === 'FAILED_ACK') {
    outcome = 'VERIFICATION_INCONCLUSIVE';
    diagnosis.push('Command not acknowledged — cannot confirm whether physical/simulated action started.');
    summary = 'Command acknowledgement missing; outcome is inconclusive pending actuator telemetry.';
  } else if (command.status === 'UNRESPONSIVE') {
    outcome = 'RESPONSE_FAILED';
    diagnosis.push('Actuator unresponsive during command window.');
    diagnosis.push('Possible communication timeout or stuck relay.');
    summary = `${actuator?.name ?? command.actuator_id} remained unresponsive.`;
  } else if (faultySensors.length > 0) {
    outcome = 'VERIFICATION_INCONCLUSIVE';
    diagnosis.push(`Sensor malfunction during verification: ${faultySensors.map((s) => s.sensor_key).join(', ')}.`);
    summary = 'Actuator executed, but faulty sensor(s) prevent confirming true environmental change.';
  } else if (command.actuator_id === 'alarm') {
    outcome = 'SUCCESSFULLY_VERIFIED';
    summary = 'Safety alarm acknowledgement verified. Operator response remains required to resolve hazard.';
  } else if (command.actuator_id === 'lighting') {
    if (after.light_level === true) {
      outcome = 'SUCCESSFULLY_VERIFIED';
      summary = 'LDR digital state transitioned to bright (true) after lighting command.';
    } else {
      outcome = 'RESPONSE_FAILED';
      diagnosis.push('Environmental conditions remain unresolved (LDR still reports dark).');
      diagnosis.push('Inspect lighting relay or LDR orientation.');
      summary = 'Lighting command acknowledged but LDR remained dark.';
    }
  } else {
    // Fan or cooling: inspect gradual delta
    const tDelta =
      typeof before.temperature === 'number' && typeof after.temperature === 'number'
        ? after.temperature - before.temperature
        : 0;
    const gDelta =
      typeof before.gas_level === 'number' && typeof after.gas_level === 'number'
        ? after.gas_level - before.gas_level
        : 0;
    const aqDelta =
      typeof before.air_quality === 'number' && typeof after.air_quality === 'number'
        ? after.air_quality - before.air_quality
        : 0;

    if (tDelta <= -1.2 || gDelta <= -240 || aqDelta <= -240) {
      outcome = 'SUCCESSFULLY_VERIFIED';
      summary = `Observed expected gradual recovery (${Object.entries(deltas).map(([k, v]) => `${k} ${v}`).join(', ')}) over ${elapsedSeconds}s.`;
    } else if (tDelta <= -0.4 || gDelta <= -90 || aqDelta <= -90) {
      outcome = 'PARTIALLY_SUCCESSFUL';
      diagnosis.push('Insufficient response time for full return to nominal baseline.');
      summary = `Partial improvement measured (${Object.entries(deltas).map(([k, v]) => `${k} ${v}`).join(', ')}). Continuing to monitor.`;
    } else if (elapsedSeconds < 4) {
      outcome = 'VERIFICATION_INCONCLUSIVE';
      diagnosis.push('Insufficient response time elapsed since command dispatch.');
      summary = 'Elapsed window too short to rule out lag; keeping verification inconclusive.';
    } else {
      outcome = 'RESPONSE_FAILED';
      diagnosis.push('Environmental conditions remain unresolved after actuator window.');
      diagnosis.push('Response may be insufficient or inappropriate for the active source load.');
      summary = `No meaningful recovery measured after ${elapsedSeconds}s (${Object.entries(deltas).map(([k, v]) => `${k} ${v}`).join(', ')}).`;
    }
  }

  return {
    ...verification,
    completed_at: new Date().toISOString(),
    elapsed_seconds: elapsedSeconds,
    after_readings: after,
    observed_deltas: deltas,
    sensor_health_during_check: sensorHealthState,
    outcome,
    failure_diagnosis: diagnosis,
    evidence_summary: summary,
  };
}
