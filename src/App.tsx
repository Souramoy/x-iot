import React, { useEffect } from 'react';
import { AppLayout } from './components/Layout';
import { useXiotStore } from './stores/useXiotStore';
import { OverviewPage } from './pages/OverviewPage';
import { LiveMonitoringPage } from './pages/LiveMonitoringPage';
import { SimulationLabPage } from './pages/SimulationLabPage';
import { SensorHealthPage } from './pages/SensorHealthPage';
import { ExplainabilityPage } from './pages/ExplainabilityPage';
import { HistoricalIntelligencePage } from './pages/HistoricalIntelligencePage';
import { AutonomousDecisionPage } from './pages/AutonomousDecisionPage';
import { ResponseVerificationPage } from './pages/ResponseVerificationPage';
import { IncidentReportsPage } from './pages/IncidentReportsPage';
import { SystemConfigPage } from './pages/SystemConfigPage';

export default function App() {
  const {
    activePage,
    theme,
    fetchSnapshot,
    fetchModelMetrics,
    fetchPresets,
    loading,
    error,
    snapshot,
  } = useXiotStore();

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    fetchSnapshot();
    fetchModelMetrics();
    fetchPresets();
    const timer = window.setInterval(() => {
      fetchSnapshot();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [fetchSnapshot, fetchModelMetrics, fetchPresets]);

  const renderPage = () => {
    if (loading && !snapshot) {
      return (
        <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
          Initializing XIoT intelligence pipeline…
        </div>
      );
    }
    if (error && !snapshot) {
      return (
        <div className="p-6 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-800 dark:text-rose-200">
          Could not connect to XIoT backend: {error}
        </div>
      );
    }

    switch (activePage) {
      case 'overview':
        return <OverviewPage />;
      case 'monitoring':
        return <LiveMonitoringPage />;
      case 'simulation':
        return <SimulationLabPage />;
      case 'sensor-health':
        return <SensorHealthPage />;
      case 'explainability':
        return <ExplainabilityPage />;
      case 'history':
        return <HistoricalIntelligencePage />;
      case 'decisions':
        return <AutonomousDecisionPage />;
      case 'verification':
        return <ResponseVerificationPage />;
      case 'reports':
        return <IncidentReportsPage />;
      case 'settings':
        return <SystemConfigPage />;
    }
  };

  return <AppLayout>{renderPage()}</AppLayout>;
}
