import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  ShieldAlert,
  WifiOff,
  XCircle,
} from 'lucide-react';
import type { EnvironmentalClass, SensorHealthStatus, VerificationOutcome } from '../../shared/types';

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toISOString().slice(0, 10)} ${d.toTimeString().slice(0, 8)}`;
}

export function formatClassLabel(cls: EnvironmentalClass): string {
  return cls
    .split('_')
    .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

export function getClassTone(cls: EnvironmentalClass): string {
  switch (cls) {
    case 'NORMAL':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'HIGH_ACTIVITY':
    case 'LOW_LIGHT':
      return 'text-blue-700 dark:text-blue-400';
    case 'POOR_AIR_QUALITY':
    case 'TEMPERATURE_HAZARD':
    case 'SENSOR_ANOMALY':
      return 'text-amber-700 dark:text-amber-400';
    case 'GAS_HAZARD':
    case 'FIRE_SUSPECTED':
    case 'CRITICAL_ENVIRONMENT':
      return 'text-rose-700 dark:text-rose-400';
  }
}

export function HealthStatusLabel({ status }: { status: SensorHealthStatus }) {
  if (status === 'HEALTHY') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Healthy
      </span>
    );
  }
  if (status === 'DEGRADED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Degraded
      </span>
    );
  }
  if (status === 'DISCONNECTED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        Disconnected
      </span>
    );
  }
  if (status === 'STALE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        Stale Data
      </span>
    );
  }
  if (status === 'FAULTY') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        Faulty
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
      Unknown
    </span>
  );
}

export function VerificationLabel({ outcome }: { outcome: VerificationOutcome }) {
  if (outcome === 'SUCCESSFULLY_VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        Successfully Verified
      </span>
    );
  }
  if (outcome === 'PARTIALLY_SUCCESSFUL') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Partially Successful
      </span>
    );
  }
  if (outcome === 'RESPONSE_FAILED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        Response Failed
      </span>
    );
  }
  if (outcome === 'PENDING') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        Pending Check
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" />
      Verification Inconclusive
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
          {subtitle}
        </p>
      </div>
      {actions ? <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div> : null}
    </div>
  );
}
