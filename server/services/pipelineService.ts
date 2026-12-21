import crypto from 'crypto';
import type {
  ActuatorFaultMode,
  ActuatorKey,
  AutonomousDecision,
  DashboardSnapshot,
  EnvironmentState,
  EnvironmentalEvent,
  MlPrediction,
  OperatingMode,
  ResponseVerification,
  SensorFaultMode,
  SensorHealthRecord,
  SensorKey,
  ShapExplanation,
  SimulationPresetId,
  SystemConfiguration,
  TelemetryReading,
} from '../../shared/types';
import { HardwareDataAdapter } from '../adapters/hardwareAdapter';
import { SIMULATION_PRESETS, SimulationDataAdapter } from '../adapters/simulationAdapter';
import { xiotStore } from '../db/store';
import { evaluateAutonomousDecision } from '../intelligence/decisionEngine';
import { evaluateHistoricalReuse } from '../intelligence/historicalIntelligence';
import { generateIncidentReport } from '../intelligence/incidentReporter';
import { NotificationEngine } from '../intelligence/notificationEngine';
import { getEnvironmentalModel } from '../intelligence/randomForest';
import { assessSensorHealth } from '../intelligence/sensorHealth';
import { explainPredictionWithShap } from '../intelligence/shapExplainer';
import {
  applyActuatorFaultMode,
  createPendingVerification,
  finalizeVerification,
  issueActuatorCommand,
} from '../intelligence/verificationEngine';
import { isGeminiConfigured } from '../lib/gemini';

export class XiotPipelineService {
  public readonly simAdapter = new SimulationDataAdapter();
  public readonly hwAdapter = new HardwareDataAdapter();
  public readonly notifier = new NotificationEngine();
  public readonly model = getEnvironmentalModel();

  private simTimer: NodeJS.Timeout | null = null;
  private hwTimer: NodeJS.Timeout | null = null;

  private latestTelemetry: TelemetryReading | null = null;
  private latestHealth: SensorHealthRecord[] = [];
  private latestPrediction: MlPrediction | null = null;
  private latestExplanation: ShapExplanation | null = null;
  private latestDecision: AutonomousDecision | null = null;
  private activeVerification: ResponseVerification | null = null;
  private activeVerificationTicks = 0;

  constructor() {
    // Hydrate initial single baseline reading so dashboard opens with real calculated pipeline data immediately
    const initialReading = this.simAdapter.generateReading(xiotStore.db.actuators);
    this.processTelemetry(initialReading, false);
    this.startLoops();
  }

  public startLoops(): void {
    this.restartSimulationTimer();
    this.restartHardwareTimer();
  }

  public stopLoops(): void {
    if (this.simTimer) clearInterval(this.simTimer);
    if (this.hwTimer) clearInterval(this.hwTimer);
    this.simTimer = null;
    this.hwTimer = null;
  }

  private restartSimulationTimer(): void {
    if (this.simTimer) clearInterval(this.simTimer);
    const intervalMs = Math.max(1000, xiotStore.db.system_configurations.simulation_interval_ms || 2000);
    this.simTimer = setInterval(() => {
      if (xiotStore.db.system_configurations.operating_mode === 'simulation' && this.simAdapter.isRunning()) {
        this.runSimulationTick();
      }
    }, intervalMs);
  }

  private restartHardwareTimer(): void {
    if (this.hwTimer) clearInterval(this.hwTimer);
    const intervalMs = Math.max(1500, xiotStore.db.system_configurations.hardware_poll_interval_ms || 2500);
    this.hwTimer = setInterval(async () => {
      if (xiotStore.db.system_configurations.operating_mode === 'hardware') {
        const hwCfg = this.hwAdapter.getConfig();
        if (hwCfg.apiUrl) {
          const { reading } = await this.hwAdapter.pollExternalApi();
          if (reading) {
            this.processTelemetry(reading, true);
          }
        }
        const status = this.hwAdapter.getStatus(xiotStore.db.system_configurations.stale_data_threshold_seconds);
        if (status.connection_state === 'DISCONNECTED' || status.connection_state === 'STALE_DATA') {
          const notifs = this.notifier.maybeEmit({
            trigger_type: 'HARDWARE_DISCONNECTED',
            severity: 'WARNING',
            subject: `Hardware Status: ${status.connection_state}`,
            message: status.last_error || `ESP32 device ${status.device_id} is ${status.connection_state}.`,
            event_id: null,
            dedupeKey: `hw-${status.connection_state}`,
            config: xiotStore.db.system_configurations,
          });
          if (notifs.length) {
            xiotStore.db.notifications.push(...notifs);
            xiotStore.scheduleSave();
          }
        }
      }
    }, intervalMs);
  }

  public runSimulationTick(): TelemetryReading {
    const reading = this.simAdapter.generateReading(xiotStore.db.actuators);
    this.processTelemetry(reading, true);
    return reading;
  }

  public processTelemetry(reading: TelemetryReading, allowAutoActions: boolean): {
    reading: TelemetryReading;
    health: SensorHealthRecord[];
    prediction: MlPrediction;
    explanation: ShapExplanation;
    decision: AutonomousDecision;
  } {
    const cfg = xiotStore.db.system_configurations;

    // Update device last seen
    const dev = xiotStore.db.devices.find((d) => d.id === reading.device_id);
    if (dev) dev.last_seen_at = reading.timestamp;

    // Step 1 & 2: Store normalized telemetry
    const history = xiotStore.db.telemetry_readings.filter((r) => r.source === reading.source);
    xiotStore.db.telemetry_readings.push(reading);
    if (xiotStore.db.telemetry_readings.length > 160) {
      xiotStore.db.telemetry_readings = xiotStore.db.telemetry_readings.slice(-160);
    }
    this.latestTelemetry = reading;

    // Step 3: Independent Sensor Health & Reliability Assessment
    const health = assessSensorHealth(reading, history, cfg.stale_data_threshold_seconds);
    this.latestHealth = health;
    xiotStore.db.sensor_health_records.push(...health);
    if (xiotStore.db.sensor_health_records.length > 140) {
      xiotStore.db.sensor_health_records = xiotStore.db.sensor_health_records.slice(-140);
    }

    // Step 4: Random Forest Environmental Classification
    const prediction = this.model.predict(reading, health);
    this.latestPrediction = prediction;
    xiotStore.db.ml_predictions.push(prediction);
    if (xiotStore.db.ml_predictions.length > 80) {
      xiotStore.db.ml_predictions = xiotStore.db.ml_predictions.slice(-80);
    }

    // Step 5: First-stage Tree-Path SHAP Explanation
    const explanation = explainPredictionWithShap(this.model, reading, prediction, health);
    this.latestExplanation = explanation;
    xiotStore.db.shap_explanations.push(explanation);
    if (xiotStore.db.shap_explanations.length > 60) {
      xiotStore.db.shap_explanations = xiotStore.db.shap_explanations.slice(-60);
    }

    // Check active response verification progression
    if (this.activeVerification && this.activeVerification.outcome === 'PENDING') {
      this.activeVerificationTicks += 1;
      const elapsedSec = Math.max(
        1,
        Math.round((Date.parse(reading.timestamp) - Date.parse(this.activeVerification.started_at)) / 1000)
      );
      const cmd = xiotStore.db.actuator_commands.find((c) => c.id === this.activeVerification?.command_id);
      const act = xiotStore.db.actuators.find((a) => a.id === this.activeVerification?.actuator_id);

      // Finalize after 4 ticks (~8s), immediately if command failed/blocked, or if alarm/lighting
      const shouldFinalize =
        !cmd ||
        cmd.status !== 'EXECUTED' ||
        cmd.actuator_id === 'alarm' ||
        cmd.actuator_id === 'lighting' ||
        this.activeVerificationTicks >= 4;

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

        // Update linked event verification status
        const linkedEvt = xiotStore.db.environmental_events.find((e) => e.id === finalized.event_id);
        if (linkedEvt) {
          linkedEvt.verification_outcome = finalized.outcome;
          linkedEvt.final_status =
            finalized.outcome === 'SUCCESSFULLY_VERIFIED'
              ? 'RESOLVED'
              : finalized.outcome === 'RESPONSE_FAILED'
                ? 'UNRESOLVED'
                : 'DIAGNOSING';
        }

        // Notify on failed verification
        if (finalized.outcome === 'RESPONSE_FAILED') {
          const notifs = this.notifier.maybeEmit({
            trigger_type: 'VERIFICATION_FAILED',
            severity: 'CRITICAL',
            subject: `Response Verification Failed (${finalized.actuator_id})`,
            message: finalized.evidence_summary,
            event_id: finalized.event_id,
            dedupeKey: `ver-fail-${finalized.actuator_id}`,
            config: cfg,
          });
          if (notifs.length) xiotStore.db.notifications.push(...notifs);
        }
      }
    }

    // Step 6: Historical Event Intelligence & Reuse Evaluation
    const historical = evaluateHistoricalReuse(reading, prediction.predicted_class, health, xiotStore.db.environmental_events, {
      thresholdRequired: cfg.historical_similarity_threshold,
      minSimilarityScore: cfg.historical_min_similarity_score,
      requireApprovalForGasHazard: cfg.require_approval_for_gas_hazard,
    });

    // Record incident event when non-NORMAL and either event class changed or no active recent matching event
    const recentSameEvent = xiotStore.db.environmental_events
      .filter((e) => e.source === reading.source && e.event_type === prediction.predicted_class)
      .at(-1);
    const shouldCreateEvent =
      prediction.predicted_class !== 'NORMAL' &&
      (!recentSameEvent || Date.parse(reading.timestamp) - Date.parse(recentSameEvent.timestamp) > 25000);

    let activeEventId = recentSameEvent?.id ?? `evt-${crypto.randomBytes(4).toString('hex')}`;
    let activeEvent: EnvironmentalEvent | undefined = recentSameEvent;

    if (shouldCreateEvent) {
      const avgHealth = Math.round(health.reduce((s, h) => s + h.reliability_score, 0) / health.length);
      activeEvent = {
        id: `evt-${crypto.randomBytes(4).toString('hex')}`,
        device_id: reading.device_id,
        source: reading.source,
        event_type: prediction.predicted_class,
        timestamp: reading.timestamp,
        telemetry_snapshot: reading,
        sensor_health_avg: avgHealth,
        prediction_confidence: prediction.confidence,
        shap_top_feature: explanation.contributions[0]?.feature ?? 'temperature',
        recommended_response: 'Pending Decision Evaluation',
        executed_response: 'NONE',
        verification_outcome: 'PENDING',
        final_status: 'ACTIVE',
        notes: explanation.explanation_text,
      };
      activeEventId = activeEvent.id;
      xiotStore.db.environmental_events.push(activeEvent);
      for (const m of historical.matches.slice(0, 5)) {
        xiotStore.db.historical_event_matches.push({
          id: `hm-${crypto.randomBytes(4).toString('hex')}`,
          event_id: activeEvent.id,
          matched_event_id: m.event_id,
          similarity_score: m.similarity_score,
          created_at: reading.timestamp,
        });
      }
    }

    // Step 7 & 8: Autonomous Decision Engine & Structured Trace
    const decision = evaluateAutonomousDecision({
      eventId: activeEventId,
      telemetryId: reading.id,
      prediction,
      healthRecords: health,
      historical,
      actuators: xiotStore.db.actuators,
      policies: xiotStore.db.response_policies,
      requireApprovalForGasHazard: cfg.require_approval_for_gas_hazard,
    });
    this.latestDecision = decision;
    if (activeEvent) {
      activeEvent.recommended_response = decision.selected_action_label;
      if (decision.requires_human_approval && activeEvent.final_status === 'ACTIVE') {
        activeEvent.final_status = 'AWAITING_APPROVAL';
      }
    }

    // Keep latest decisions compact (only persist non-normal or manual evaluations frequently)
    if (prediction.predicted_class !== 'NORMAL' || xiotStore.db.autonomous_decisions.length < 3) {
      xiotStore.db.autonomous_decisions.push(decision);
    }

    // Step 9 & 10: Optional auto-execution ONLY for safe approved policies in simulation mode
    if (
      allowAutoActions &&
      shouldCreateEvent &&
      reading.source === 'simulation' &&
      cfg.auto_execute_safe_policies &&
      !decision.requires_human_approval &&
      decision.selected_actuator &&
      !this.activeVerification
    ) {
      this.executeActuatorAction({
        actuatorId: decision.selected_actuator,
        action: 'ACTIVATE',
        decisionId: decision.id,
        eventId: decision.event_id,
      });
    }

    // Step 13: Event-driven notifications (with cooldown/dedupe)
    if (prediction.predicted_class === 'FIRE_SUSPECTED' || prediction.predicted_class === 'CRITICAL_ENVIRONMENT' || prediction.predicted_class === 'GAS_HAZARD') {
      const notifs = this.notifier.maybeEmit({
        trigger_type: 'CRITICAL_ENVIRONMENT',
        severity: 'CRITICAL',
        subject: `Critical Environmental Alert: ${prediction.predicted_class}`,
        message: `${explanation.explanation_text} Decision: ${decision.selected_action_label}.`,
        event_id: activeEventId,
        dedupeKey: `env-${prediction.predicted_class}`,
        config: cfg,
      });
      if (notifs.length) xiotStore.db.notifications.push(...notifs);
    }

    const faultySensors = health.filter((h) => h.health_status === 'FAULTY' || h.health_status === 'DISCONNECTED');
    if (faultySensors.length > 0) {
      const notifs = this.notifier.maybeEmit({
        trigger_type: 'SERIOUS_SENSOR_FAULT',
        severity: 'WARNING',
        subject: `Sensor Integrity Fault: ${faultySensors.map((s) => s.sensor_key).join(', ')}`,
        message: faultySensors.map((s) => `${s.sensor_key}: ${s.detected_fault ?? s.health_status}`).join(' | '),
        event_id: activeEventId,
        dedupeKey: `fault-${faultySensors.map((s) => s.sensor_key).sort().join('-')}`,
        config: cfg,
      });
      if (notifs.length) xiotStore.db.notifications.push(...notifs);
    }

    // Auto-reset actuators when environment returns cleanly to NORMAL
    if (prediction.predicted_class === 'NORMAL' && !this.activeVerification) {
      for (const act of xiotStore.db.actuators) {
        if (act.id === 'alarm' && act.is_active) {
          act.is_active = false;
        }
      }
    }

    xiotStore.scheduleSave();
    return { reading, health, prediction, explanation, decision };
  }

  public executeActuatorAction(params: {
    actuatorId: ActuatorKey;
    action: 'ACTIVATE' | 'DEACTIVATE' | 'HOLD';
    decisionId?: string;
    eventId?: string;
  }) {
    const actuator = xiotStore.db.actuators.find((a) => a.id === params.actuatorId);
    if (!actuator) {
      throw new Error(`Unknown actuator: ${params.actuatorId}`);
    }
    const mode = xiotStore.db.system_configurations.operating_mode;
    const isSimulated = mode === 'simulation';
    const decisionId = params.decisionId ?? this.latestDecision?.id ?? 'manual';
    const eventId = params.eventId ?? this.latestDecision?.event_id ?? 'manual';
    const deviceId = this.latestTelemetry?.device_id ?? (isSimulated ? 'sim_node_01' : xiotStore.db.system_configurations.hardware_device_id);

    const command = issueActuatorCommand({
      decisionId,
      eventId,
      deviceId,
      actuator,
      action: params.action,
      isSimulated,
    });
    xiotStore.db.actuator_commands.push(command);

    if (this.latestDecision && this.latestDecision.id === decisionId) {
      this.latestDecision.executed = command.status === 'EXECUTED';
      this.latestDecision.command_id = command.id;
    }

    const linkedEvt = xiotStore.db.environmental_events.find((e) => e.id === eventId);
    if (linkedEvt) {
      linkedEvt.executed_response = params.actuatorId;
    }

    // Open response verification record if we have a telemetry baseline
    let verification: ResponseVerification | null = null;
    if (this.latestTelemetry && params.action === 'ACTIVATE') {
      verification = createPendingVerification(command, this.latestTelemetry, this.latestHealth);
      if (command.status !== 'EXECUTED') {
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
          linkedEvt.final_status = verification.outcome === 'RESPONSE_FAILED' ? 'UNRESOLVED' : 'DIAGNOSING';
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

  public evaluateDecisionNow() {
    if (!this.latestTelemetry) {
      return null;
    }
    const result = this.processTelemetry(this.latestTelemetry, false);
    return result.decision;
  }

  public approveLatestDecision(approved: boolean) {
    if (!this.latestDecision) return null;
    this.latestDecision.approval_status = approved ? 'APPROVED' : 'REJECTED';
    const linkedEvt = xiotStore.db.environmental_events.find((e) => e.id === this.latestDecision?.event_id);
    if (approved && this.latestDecision.selected_actuator) {
      const exec = this.executeActuatorAction({
        actuatorId: this.latestDecision.selected_actuator,
        action: 'ACTIVATE',
        decisionId: this.latestDecision.id,
        eventId: this.latestDecision.event_id,
      });
      if (linkedEvt) linkedEvt.executed_response = this.latestDecision.selected_actuator;
      xiotStore.scheduleSave();
      return { decision: this.latestDecision, ...exec };
    }
    if (linkedEvt) linkedEvt.final_status = 'RESOLVED';
    xiotStore.scheduleSave();
    return { decision: this.latestDecision };
  }

  public async generateReportForLatest(eventId?: string) {
    const event =
      (eventId ? xiotStore.db.environmental_events.find((e) => e.id === eventId) : null) ??
      xiotStore.db.environmental_events.at(-1);
    const telemetry = this.latestTelemetry ?? event?.telemetry_snapshot;
    if (!event || !telemetry) {
      throw new Error('No telemetry or event available to generate a report.');
    }

    const command =
      xiotStore.db.actuator_commands.filter((c) => c.event_id === event.id).at(-1) ??
      xiotStore.db.actuator_commands.at(-1) ??
      null;
    const verification =
      xiotStore.db.response_verifications.filter((v) => v.event_id === event.id).at(-1) ??
      xiotStore.db.response_verifications.at(-1) ??
      null;
    const decision =
      xiotStore.db.autonomous_decisions.filter((d) => d.event_id === event.id).at(-1) ??
      this.latestDecision;

    const report = await generateIncidentReport({
      event,
      telemetry,
      healthRecords: this.latestHealth,
      prediction: this.latestPrediction,
      explanation: this.latestExplanation,
      decision,
      command,
      verification,
    });
    xiotStore.db.incident_reports.push(report);
    xiotStore.saveNow();
    return report;
  }

  public setOperatingMode(mode: OperatingMode): void {
    xiotStore.db.system_configurations.operating_mode = mode;
    if (mode === 'hardware') {
      // Clear active simulation state display without fabricating hardware readings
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
      // Re-emit latest simulation reading cleanly
      const reading = this.simAdapter.generateReading(xiotStore.db.actuators);
      this.processTelemetry(reading, false);
    }
    xiotStore.scheduleSave();
  }

  public updateConfig(partial: Partial<SystemConfiguration>): SystemConfiguration {
    const cfg = xiotStore.db.system_configurations;
    const prevMode = cfg.operating_mode;
    const prevSimInterval = cfg.simulation_interval_ms;
    const prevHwInterval = cfg.hardware_poll_interval_ms;

    Object.assign(cfg, {
      ...partial,
      simulation_interval_ms: Math.max(1000, Number(partial.simulation_interval_ms ?? cfg.simulation_interval_ms)),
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
      ),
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

  public updateEnvironment(partial: Partial<EnvironmentState>) {
    const env = this.simAdapter.updateEnvironment(partial);
    if (xiotStore.db.system_configurations.operating_mode === 'simulation') {
      this.runSimulationTick();
    }
    return env;
  }

  public setSensorFault(sensor: SensorKey, faultMode: SensorFaultMode) {
    this.simAdapter.setSensorFault(sensor, faultMode);
    if (xiotStore.db.system_configurations.operating_mode === 'simulation') {
      this.runSimulationTick();
    }
  }

  public setActuatorFault(actuatorId: ActuatorKey, faultMode: ActuatorFaultMode) {
    const actuator = xiotStore.db.actuators.find((a) => a.id === actuatorId);
    if (!actuator) throw new Error(`Unknown actuator: ${actuatorId}`);
    applyActuatorFaultMode(actuator, faultMode);
    xiotStore.saveNow();
    return actuator;
  }

  public applyPreset(presetId: SimulationPresetId) {
    const preset = this.simAdapter.applyPreset(presetId);
    if (!preset) return null;
    // Reset actuators on baseline/new preset so scenario runs cleanly
    for (const act of xiotStore.db.actuators) {
      act.is_active = false;
    }
    this.activeVerification = null;
    this.activeVerificationTicks = 0;
    if (xiotStore.db.system_configurations.operating_mode === 'simulation') {
      // Clear prior simulation step window so intentional preset jump does not trigger false transient rate-of-change fault
      xiotStore.db.telemetry_readings = xiotStore.db.telemetry_readings.filter((r) => r.source !== 'simulation');
      this.runSimulationTick();
    }
    return preset;
  }

  public resetSimulation() {
    this.simAdapter.resetAll();
    xiotStore.resetRuntimeData();
    this.activeVerification = null;
    this.activeVerificationTicks = 0;
    this.notifier.clearCooldowns();
    const reading = this.simAdapter.generateReading(xiotStore.db.actuators);
    this.processTelemetry(reading, false);
  }

  public getPresets() {
    return SIMULATION_PRESETS;
  }

  public getSnapshot(): DashboardSnapshot {
    const cfg = xiotStore.db.system_configurations;
    const mode = cfg.operating_mode;
    const hwStatus = this.hwAdapter.getStatus(cfg.stale_data_threshold_seconds);
    const telemetryHistory =
      mode === 'hardware'
        ? this.hwAdapter.getHistory(cfg.hardware_device_id, 60)
        : xiotStore.db.telemetry_readings.filter((r) => r.source === 'simulation').slice(-60);

    return {
      mode,
      simulation: this.simAdapter.getStatus(),
      hardware: hwStatus,
      latest_telemetry: mode === 'hardware' ? hwStatus.latest_telemetry : this.latestTelemetry,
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
        read_key_configured: Boolean(process.env.READ_KEY?.trim()),
      },
    };
  }
}

export const pipelineService = new XiotPipelineService();
