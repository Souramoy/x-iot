import React, { useState } from 'react';
import {
  Activity,
  BookOpen,
  Brain,
  CheckSquare,
  Cpu,
  FileText,
  GitBranch,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Pause,
  Play,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { PageId, useXiotStore } from '../stores/useXiotStore';
import { GuideModal } from './GuideModal';

const NAV_ITEMS: Array<{ id: PageId; label: string; group: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview Dashboard', group: 'Monitoring', icon: LayoutDashboard },
  { id: 'monitoring', label: 'Live Monitoring', group: 'Monitoring', icon: Activity },
  { id: 'simulation', label: 'Simulation Lab', group: 'Control & Faults', icon: SlidersHorizontal },
  { id: 'sensor-health', label: 'Sensor Health Centre', group: 'Intelligence', icon: ShieldCheck },
  { id: 'explainability', label: 'Explainability Centre', group: 'Intelligence', icon: Brain },
  { id: 'history', label: 'Historical Intelligence', group: 'Intelligence', icon: History },
  { id: 'decisions', label: 'Autonomous Decisions', group: 'Response', icon: GitBranch },
  { id: 'verification', label: 'Response Verification', group: 'Response', icon: CheckSquare },
  { id: 'reports', label: 'Incident Reports', group: 'Operations', icon: FileText },
  { id: 'settings', label: 'System Configuration', group: 'Operations', icon: Settings },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    activePage,
    setActivePage,
    theme,
    toggleTheme,
    mobileNavOpen,
    setMobileNavOpen,
    snapshot,
    setOperatingMode,
    startSimulation,
    pauseSimulation,
    actionBanner,
    clearActionBanner,
  } = useXiotStore();
  const [guideOpen, setGuideOpen] = useState(false);

  const currentNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];
  const mode = snapshot?.mode ?? 'simulation';
  const simRunning = snapshot?.simulation.running ?? false;
  const hwState = snapshot?.hardware.connection_state ?? 'DISCONNECTED';

  const groups = ['Monitoring', 'Control & Faults', 'Intelligence', 'Response', 'Operations'];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white dark:bg-[#0E131D] border-r border-slate-200 dark:border-slate-800">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          onClick={() => setActivePage('overview')}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <span className="w-7 h-7 rounded-md bg-slate-900 dark:bg-blue-600 text-white flex items-center justify-center">
            <Cpu className="w-4 h-4" />
          </span>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            XIoT
          </span>
        </button>
        <button
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {groups.map((group) => (
          <div key={group}>
            <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {group}
            </div>
            <div className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActivePage(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors whitespace-nowrap text-left ${
                      active
                        ? 'bg-slate-100 dark:bg-slate-800/90 text-blue-700 dark:text-blue-400'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-2.5 shrink-0">
        <div
          className="flex sm:hidden items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700"
          role="group"
          aria-label="Mobile operating mode"
        >
          <button
            onClick={() => setOperatingMode('simulation')}
            className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${
              mode === 'simulation'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Simulation
          </button>
          <button
            onClick={() => setOperatingMode('hardware')}
            className={`flex-1 py-1.5 text-xs font-medium rounded transition-colors ${
              mode === 'hardware'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Hardware
          </button>
        </div>
        <button
          onClick={() => {
            setGuideOpen(true);
            setMobileNavOpen(false);
          }}
          className="w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium text-blue-700 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 hover:bg-blue-100/80 dark:hover:bg-blue-950/50 transition-colors"
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span>How It Works (Guide)</span>
        </button>
        <div className="space-y-1">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            Explainable IoT Console
          </div>
          <div className="font-mono tabular-nums text-[11px]">
            {mode === 'simulation' ? 'node: sim_node_01' : `node: ${snapshot?.hardware.device_id ?? 'esp32_01'}`}
          </div>
          <div className="text-[11px]">
            Schema v1.0 · RF synthetic validation
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full z-10">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (compact single row, 3 zones) */}
        <header className="sticky top-0 z-30 h-14 px-4 lg:px-6 bg-white/95 dark:bg-[#0E131D]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          {/* Zone 1: Mobile trigger + Breadcrumb */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-1 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
                XIoT
              </span>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {currentNav.label}
              </span>
            </div>
          </div>

          {/* Zone 2: Quiet unboxed live metadata */}
          <div className="hidden md:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums whitespace-nowrap">
            <span>{mode === 'simulation' ? 'Simulation Mode' : 'Hardware Mode'}</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                mode === 'simulation'
                  ? simRunning
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-amber-700 dark:text-amber-400 font-medium'
                  : hwState === 'CONNECTED'
                    ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                    : 'text-rose-700 dark:text-rose-400 font-medium'
              }
            >
              {mode === 'simulation' ? (simRunning ? 'Running (2s)' : 'Paused') : hwState.replace('_', ' ')}
            </span>
          </div>

          {/* Zone 3: Mode segmented control + theme toggle + primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className="hidden sm:flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md border border-slate-200 dark:border-slate-700"
              role="group"
              aria-label="Operating mode"
            >
              <button
                onClick={() => setOperatingMode('simulation')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  mode === 'simulation'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Simulation
              </button>
              <button
                onClick={() => setOperatingMode('hardware')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  mode === 'hardware'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Hardware
              </button>
            </div>

            <button
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {mode === 'simulation' && (
              <button
                onClick={() => (simRunning ? pauseSimulation() : startSimulation())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-blue-600 text-white hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
              >
                {simRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{simRunning ? 'Pause' : 'Start'}</span>
              </button>
            )}
          </div>
        </header>

        {/* Honest Hardware Disconnection Safety Banner */}
        {mode === 'hardware' && hwState !== 'CONNECTED' && (
          <div className="px-4 lg:px-6 py-2.5 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-200 dark:border-rose-900/60 flex items-center justify-between gap-4 text-xs text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                <strong>{hwState.replace('_', ' ')}</strong>: No live ESP32 telemetry stream active. Simulation fallback is strictly disabled in Hardware Mode. Configure <span className="font-mono">HARDWARE_API_URL</span> or POST telemetry to <span className="font-mono">/api/hardware/telemetry</span>.
              </span>
            </div>
            <button
              onClick={() => setOperatingMode('simulation')}
              className="font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
            >
              Return to Simulation
            </button>
          </div>
        )}

        {/* Action Feedback Strip */}
        {actionBanner && (
          <div className="px-4 lg:px-6 py-2 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-900/60 flex items-center justify-between gap-4 text-xs text-blue-900 dark:text-blue-200">
            <span>{actionBanner}</span>
            <button
              onClick={clearActionBanner}
              aria-label="Dismiss notification"
              className="text-blue-700 dark:text-blue-300 hover:underline whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      <GuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
