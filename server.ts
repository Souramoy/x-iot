import 'dotenv/config';
import express from 'express';
import path from 'path';
import type { ActuatorFaultMode, ActuatorKey, OperatingMode, SensorFaultMode, SensorKey, SimulationPresetId } from './shared/types';
import { xiotStore } from './server/db/store';
import { pipelineService } from './server/services/pipelineService';

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '1mb' }));

// Helper to optionally enforce API keys on built-in hardware ingestion endpoints
function checkOptionalApiKey(req: express.Request, envVarName: 'INGEST_KEY' | 'READ_KEY'): boolean {
  const expected = process.env[envVarName]?.trim();
  if (!expected) return true; // Open in local dev when key env var is unset
  const provided = String(req.headers['x-api-key'] || '').trim();
  return provided === expected;
}

// ---------- Health & Unified Dashboard Snapshot ----------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'xiot-intelligence-api', mode: xiotStore.db.system_configurations.operating_mode });
});

app.get('/api/snapshot', (_req, res) => {
  res.json(pipelineService.getSnapshot());
});

// ---------- Operating Mode ----------
app.patch('/api/mode', (req, res) => {
  const mode = req.body?.mode as OperatingMode;
  if (mode !== 'simulation' && mode !== 'hardware') {
    return res.status(400).json({ error: 'mode must be "simulation" or "hardware".' });
  }
  pipelineService.setOperatingMode(mode);
  res.json(pipelineService.getSnapshot());
});

// ---------- Common Telemetry Endpoints ----------
app.post('/api/telemetry/ingest', (req, res) => {
  if (!checkOptionalApiKey(req, 'INGEST_KEY')) {
    return res.status(401).json({ error: 'Unauthorized: invalid or missing x-api-key.' });
  }
  const result = pipelineService.hwAdapter.ingestPush(req.body);
  if (!result.valid || !result.normalized) {
    return res.status(400).json({ error: 'Invalid telemetry payload.', details: result.errors });
  }
  const processed =
    xiotStore.db.system_configurations.operating_mode === 'hardware'
      ? pipelineService.processTelemetry(result.normalized, false)
      : null;
  res.status(201).json({
    ingested: result.normalized,
    warnings: result.errors,
    pipeline_executed: Boolean(processed),
  });
});

app.get('/api/telemetry/latest', (req, res) => {
  const deviceId = typeof req.query.device_id === 'string' ? req.query.device_id : undefined;
  const source = req.query.source;
  if (source === 'hardware') {
    if (!checkOptionalApiKey(req, 'READ_KEY')) {
      return res.status(401).json({ error: 'Unauthorized: invalid or missing x-api-key.' });
    }
    const latest = pipelineService.hwAdapter.getLatest(deviceId);
    if (!latest) return res.status(404).json({ error: 'No hardware telemetry received yet.' });
    return res.json(latest);
  }
  const snap = pipelineService.getSnapshot();
  if (!snap.latest_telemetry) return res.status(404).json({ error: 'No telemetry available.' });
  res.json(snap.latest_telemetry);
});

app.get('/api/telemetry/history', (req, res) => {
  const limit = Math.max(1, Math.min(200, Number(req.query.limit || 50)));
  const deviceId = typeof req.query.device_id === 'string' ? req.query.device_id : undefined;
  const source = req.query.source;
  if (source === 'hardware') {
    if (!checkOptionalApiKey(req, 'READ_KEY')) {
      return res.status(401).json({ error: 'Unauthorized: invalid or missing x-api-key.' });
    }
    return res.json(pipelineService.hwAdapter.getHistory(deviceId, limit));
  }
  const list = xiotStore.db.telemetry_readings
    .filter((r) => (!deviceId || r.device_id === deviceId))
    .slice(-limit);
  res.json(list);
});

// Planned ESP32 REST Contract aliases
app.post('/api/hardware/telemetry', (req, res) => {
  if (!checkOptionalApiKey(req, 'INGEST_KEY')) {
    return res.status(401).json({ error: 'Unauthorized: invalid or missing x-api-key.' });
  }
  const result = pipelineService.hwAdapter.ingestPush(req.body);
  if (!result.valid || !result.normalized) {
    return res.status(400).json({ error: 'Invalid ESP32 payload.', details: result.errors });
  }
  if (xiotStore.db.system_configurations.operating_mode === 'hardware') {
    pipelineService.processTelemetry(result.normalized, false);
  }
  res.status(201).json({ ok: true, reading: result.normalized, warnings: result.errors });
});

app.get('/api/hardware/status', (_req, res) => {
  res.json(pipelineService.hwAdapter.getStatus(xiotStore.db.system_configurations.stale_data_threshold_seconds));
});

// ---------- Simulation Lab Endpoints ----------
app.post('/api/simulation/start', (_req, res) => {
  pipelineService.simAdapter.start();
  res.json(pipelineService.getSnapshot());
});

app.post('/api/simulation/pause', (_req, res) => {
  pipelineService.simAdapter.pause();
  res.json(pipelineService.getSnapshot());
});

app.post('/api/simulation/tick', (_req, res) => {
  pipelineService.runSimulationTick();
  res.json(pipelineService.getSnapshot());
});

app.post('/api/simulation/reset', (_req, res) => {
  pipelineService.resetSimulation();
  res.json(pipelineService.getSnapshot());
});

app.post('/api/simulation/reset-environment', (_req, res) => {
  pipelineService.simAdapter.resetEnvironment();
  if (xiotStore.db.system_configurations.operating_mode === 'simulation') {
    pipelineService.runSimulationTick();
  }
  res.json(pipelineService.getSnapshot());
});

app.patch('/api/simulation/environment', (req, res) => {
  pipelineService.updateEnvironment(req.body ?? {});
  res.json(pipelineService.getSnapshot());
});

app.patch('/api/simulation/sensor-fault', (req, res) => {
  const sensor = req.body?.sensor as SensorKey;
  const faultMode = req.body?.fault_mode as SensorFaultMode;
  if (!sensor || !faultMode) {
    return res.status(400).json({ error: 'sensor and fault_mode are required.' });
  }
  pipelineService.setSensorFault(sensor, faultMode);
  res.json(pipelineService.getSnapshot());
});

app.patch('/api/simulation/actuator-fault', (req, res) => {
  const actuatorId = req.body?.actuator_id as ActuatorKey;
  const faultMode = req.body?.fault_mode as ActuatorFaultMode;
  if (!actuatorId || !faultMode) {
    return res.status(400).json({ error: 'actuator_id and fault_mode are required.' });
  }
  try {
    pipelineService.setActuatorFault(actuatorId, faultMode);
    res.json(pipelineService.getSnapshot());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update actuator fault.' });
  }
});

app.get('/api/simulation/presets', (_req, res) => {
  res.json(pipelineService.getPresets());
});

app.post('/api/simulation/preset', (req, res) => {
  const presetId = req.body?.preset_id as SimulationPresetId;
  const preset = pipelineService.applyPreset(presetId);
  if (!preset) {
    return res.status(400).json({ error: `Unknown preset: ${presetId}` });
  }
  res.json(pipelineService.getSnapshot());
});

// ---------- Intelligence & Explainability ----------
app.get('/api/intelligence/metrics', (_req, res) => {
  res.json(pipelineService.model.evaluation);
});

app.get('/api/intelligence/latest', (_req, res) => {
  const snap = pipelineService.getSnapshot();
  res.json({
    prediction: snap.prediction,
    explanation: snap.explanation,
    sensor_health: snap.sensor_health,
  });
});

app.get('/api/intelligence/explanation', (_req, res) => {
  res.json({
    latest: pipelineService.getSnapshot().explanation,
    history: xiotStore.db.shap_explanations.slice(-20).reverse(),
  });
});

app.post('/api/intelligence/predict', (_req, res) => {
  const snap = pipelineService.getSnapshot();
  if (!snap.latest_telemetry) {
    return res.status(400).json({ error: 'No telemetry reading available to classify.' });
  }
  const processed = pipelineService.processTelemetry(snap.latest_telemetry, false);
  res.json(processed);
});

// ---------- Historical Intelligence ----------
app.get('/api/events', (_req, res) => {
  res.json(xiotStore.db.environmental_events.slice(-60).reverse());
});

app.get('/api/events/similar', (_req, res) => {
  const snap = pipelineService.getSnapshot();
  res.json(snap.decision?.historical_evaluation ?? null);
});

app.get('/api/policies', (_req, res) => {
  res.json(xiotStore.db.response_policies);
});

// ---------- Decisions & Actuators ----------
app.post('/api/decisions/evaluate', (_req, res) => {
  const decision = pipelineService.evaluateDecisionNow();
  if (!decision) return res.status(400).json({ error: 'No telemetry available for decision evaluation.' });
  res.json(pipelineService.getSnapshot());
});

app.post('/api/decisions/approve', (req, res) => {
  const approved = Boolean(req.body?.approved);
  const result = pipelineService.approveLatestDecision(approved);
  if (!result) return res.status(400).json({ error: 'No pending decision to approve.' });
  res.json(pipelineService.getSnapshot());
});

app.get('/api/actuators/status', (_req, res) => {
  res.json({
    actuators: xiotStore.db.actuators,
    commands: xiotStore.db.actuator_commands.slice(-25).reverse(),
  });
});

app.post('/api/actuators/command', (req, res) => {
  const actuatorId = req.body?.actuator_id as ActuatorKey;
  const action = (req.body?.action || 'ACTIVATE') as 'ACTIVATE' | 'DEACTIVATE' | 'HOLD';
  if (!actuatorId) {
    return res.status(400).json({ error: 'actuator_id is required.' });
  }
  try {
    pipelineService.executeActuatorAction({ actuatorId, action });
    res.json(pipelineService.getSnapshot());
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Command failed.' });
  }
});

app.get('/api/verification/latest', (_req, res) => {
  res.json(xiotStore.db.response_verifications.slice(-25).reverse());
});

// ---------- Incident Reports ----------
app.get('/api/reports', (_req, res) => {
  res.json(xiotStore.db.incident_reports.slice(-40).reverse());
});

app.get('/api/reports/:id', (req, res) => {
  const found = xiotStore.db.incident_reports.find((r) => r.id === req.params.id);
  if (!found) return res.status(404).json({ error: 'Report not found.' });
  res.json(found);
});

app.post('/api/reports/generate', async (req, res) => {
  try {
    const eventId = typeof req.body?.event_id === 'string' ? req.body.event_id : undefined;
    const report = await pipelineService.generateReportForLatest(eventId);
    res.status(201).json(report);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate report.' });
  }
});

// ---------- Notifications ----------
app.get('/api/notifications', (_req, res) => {
  res.json(xiotStore.db.notifications.slice(-40).reverse());
});

app.post('/api/notifications/test', (req, res) => {
  const message =
    typeof req.body?.message === 'string' && req.body.message.trim()
      ? req.body.message.trim()
      : 'Operator test dispatch from XIoT System Configuration.';
  const records = pipelineService.notifier.maybeEmit({
    trigger_type: 'TEST_DISPATCH',
    severity: 'INFO',
    subject: 'XIoT Test Notification',
    message,
    event_id: null,
    dedupeKey: `test-dispatch-${Date.now()}`,
    config: xiotStore.db.system_configurations,
  });
  xiotStore.db.notifications.push(...records);
  xiotStore.saveNow();
  res.status(201).json(records);
});

// ---------- Configuration ----------
app.get('/api/config', (_req, res) => {
  res.json(xiotStore.db.system_configurations);
});

app.patch('/api/config', (req, res) => {
  pipelineService.updateConfig(req.body ?? {});
  res.json(pipelineService.getSnapshot());
});

// ---------- Serve Vite in Dev / Static dist in Prod ----------
async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'API route not found' });
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`XIoT server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start XIoT server:', err);
  process.exit(1);
});
