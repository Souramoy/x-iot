import { create } from 'zustand';
import type {
  ActuatorFaultMode,
  ActuatorKey,
  DashboardSnapshot,
  EnvironmentState,
  IncidentReport,
  ModelEvaluationMetrics,
  OperatingMode,
  SensorFaultMode,
  SensorKey,
  SimulationPreset,
  SimulationPresetId,
  SystemConfiguration,
} from '../../shared/types';

export type PageId =
  | 'overview'
  | 'monitoring'
  | 'simulation'
  | 'sensor-health'
  | 'explainability'
  | 'history'
  | 'decisions'
  | 'verification'
  | 'reports'
  | 'settings';

interface XiotStore {
  activePage: PageId;
  theme: 'light' | 'dark';
  mobileNavOpen: boolean;
  snapshot: DashboardSnapshot | null;
  modelMetrics: ModelEvaluationMetrics | null;
  presets: SimulationPreset[];
  loading: boolean;
  error: string | null;
  generatingReport: boolean;
  actionBanner: string | null;

  setActivePage: (page: PageId) => void;
  toggleTheme: () => void;
  setMobileNavOpen: (open: boolean) => void;
  clearActionBanner: () => void;

  fetchSnapshot: () => Promise<void>;
  fetchModelMetrics: () => Promise<void>;
  fetchPresets: () => Promise<void>;

  setOperatingMode: (mode: OperatingMode) => Promise<void>;
  startSimulation: () => Promise<void>;
  pauseSimulation: () => Promise<void>;
  stepSimulationTick: () => Promise<void>;
  resetSimulation: () => Promise<void>;
  resetEnvironmentOnly: () => Promise<void>;
  updateEnvironment: (partial: Partial<EnvironmentState>) => Promise<void>;
  setSensorFault: (sensor: SensorKey, faultMode: SensorFaultMode) => Promise<void>;
  setActuatorFault: (actuatorId: ActuatorKey, faultMode: ActuatorFaultMode) => Promise<void>;
  applyPreset: (presetId: SimulationPresetId) => Promise<void>;

  evaluateDecisionNow: () => Promise<void>;
  approveDecision: (approved: boolean) => Promise<void>;
  sendActuatorCommand: (actuatorId: ActuatorKey, action: 'ACTIVATE' | 'DEACTIVATE' | 'HOLD') => Promise<void>;

  generateReport: (eventId?: string) => Promise<IncidentReport | null>;
  sendTestNotification: (message?: string) => Promise<void>;
  updateConfig: (partial: Partial<SystemConfiguration>) => Promise<void>;
}

const getInitialTheme = (): 'light' | 'dark' => {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem('xiot-theme');
  return saved === 'dark' ? 'dark' : 'light';
};

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const useXiotStore = create<XiotStore>((set, get) => ({
  activePage: 'overview',
  theme: getInitialTheme(),
  mobileNavOpen: false,
  snapshot: null,
  modelMetrics: null,
  presets: [],
  loading: true,
  error: null,
  generatingReport: false,
  actionBanner: null,

  setActivePage: (page) => set({ activePage: page, mobileNavOpen: false }),

  toggleTheme: () => {
    const next = get().theme === 'light' ? 'dark' : 'light';
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('xiot-theme', next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    }
    set({ theme: next });
  },

  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  clearActionBanner: () => set({ actionBanner: null }),

  fetchSnapshot: async () => {
    try {
      const snapshot = await apiJson<DashboardSnapshot>('/api/snapshot');
      set({ snapshot, loading: false, error: null });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Unable to reach XIoT backend.',
      });
    }
  },

  fetchModelMetrics: async () => {
    try {
      const metrics = await apiJson<ModelEvaluationMetrics>('/api/intelligence/metrics');
      set({ modelMetrics: metrics });
    } catch {
      // Ignore secondary fetch error
    }
  },

  fetchPresets: async () => {
    try {
      const presets = await apiJson<SimulationPreset[]>('/api/simulation/presets');
      set({ presets });
    } catch {
      // Ignore secondary fetch error
    }
  },

  setOperatingMode: async (mode) => {
    try {
      const snapshot = await apiJson<DashboardSnapshot>('/api/mode', {
        method: 'PATCH',
        body: JSON.stringify({ mode }),
      });
      set({
        snapshot,
        actionBanner:
          mode === 'hardware'
            ? 'Switched to Hardware Mode. No simulated fallback readings will be generated.'
            : 'Switched to Simulation Mode.',
      });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Failed to switch mode.' });
    }
  },

  startSimulation: async () => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/start', { method: 'POST' });
    set({ snapshot, actionBanner: 'Simulation resumed.' });
  },

  pauseSimulation: async () => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/pause', { method: 'POST' });
    set({ snapshot, actionBanner: 'Simulation paused.' });
  },

  stepSimulationTick: async () => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/tick', { method: 'POST' });
    set({ snapshot });
  },

  resetSimulation: async () => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/reset', { method: 'POST' });
    set({ snapshot, actionBanner: 'Simulation, faults, and runtime history reset to baseline.' });
  },

  resetEnvironmentOnly: async () => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/reset-environment', { method: 'POST' });
    set({ snapshot, actionBanner: 'Environmental sliders reset to normal baseline.' });
  },

  updateEnvironment: async (partial) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/environment', {
      method: 'PATCH',
      body: JSON.stringify(partial),
    });
    set({ snapshot });
  },

  setSensorFault: async (sensor, faultMode) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/sensor-fault', {
      method: 'PATCH',
      body: JSON.stringify({ sensor, fault_mode: faultMode }),
    });
    set({ snapshot, actionBanner: `${sensor} fault mode set to ${faultMode}.` });
  },

  setActuatorFault: async (actuatorId, faultMode) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/actuator-fault', {
      method: 'PATCH',
      body: JSON.stringify({ actuator_id: actuatorId, fault_mode: faultMode }),
    });
    set({ snapshot, actionBanner: `${actuatorId} actuator mode set to ${faultMode}.` });
  },

  applyPreset: async (presetId) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/simulation/preset', {
      method: 'POST',
      body: JSON.stringify({ preset_id: presetId }),
    });
    set({ snapshot, actionBanner: `Applied scenario preset: ${presetId.replace(/_/g, ' ')}.` });
  },

  evaluateDecisionNow: async () => {
    try {
      const snapshot = await apiJson<DashboardSnapshot>('/api/decisions/evaluate', { method: 'POST' });
      set({ snapshot, actionBanner: 'Decision engine re-evaluated current state.' });
    } catch (err) {
      set({ actionBanner: err instanceof Error ? err.message : 'Evaluation unavailable.' });
    }
  },

  approveDecision: async (approved) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/decisions/approve', {
      method: 'POST',
      body: JSON.stringify({ approved }),
    });
    set({
      snapshot,
      actionBanner: approved
        ? 'Human approval recorded. Selected action dispatched.'
        : 'Decision rejected by operator.',
    });
  },

  sendActuatorCommand: async (actuatorId, action) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/actuators/command', {
      method: 'POST',
      body: JSON.stringify({ actuator_id: actuatorId, action }),
    });
    set({ snapshot, actionBanner: `${action} command sent to ${actuatorId}.` });
  },

  generateReport: async (eventId) => {
    set({ generatingReport: true });
    try {
      const report = await apiJson<IncidentReport>('/api/reports/generate', {
        method: 'POST',
        body: JSON.stringify({ event_id: eventId }),
      });
      await get().fetchSnapshot();
      set({
        generatingReport: false,
        actionBanner: `Report ${report.incident_id} generated (${report.generator}).`,
      });
      return report;
    } catch (err) {
      set({
        generatingReport: false,
        actionBanner: err instanceof Error ? err.message : 'Could not generate report.',
      });
      return null;
    }
  },

  sendTestNotification: async (message) => {
    await apiJson('/api/notifications/test', {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    await get().fetchSnapshot();
    set({ actionBanner: 'Test notification recorded (simulated local dispatch if SMTP/SMS unconfigured).' });
  },

  updateConfig: async (partial) => {
    const snapshot = await apiJson<DashboardSnapshot>('/api/config', {
      method: 'PATCH',
      body: JSON.stringify(partial),
    });
    set({ snapshot, actionBanner: 'System configuration saved.' });
  },
}));
