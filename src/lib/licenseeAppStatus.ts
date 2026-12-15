import type { Client } from '../types/client';

// Per-app (Playground / Go / Spot) status shown in the admin Licenciés list
// and used by its e-mail export filters. Mirrors ClientDetailView's
// appBillingBadge: app off ⇒ "Non activé"; on ⇒ Actif / Impayé / Verrouillé
// from the billing-ok flag + overdue_since/grace lock clock.

export type AppStatusKey = 'active' | 'overdue' | 'locked' | 'off';

export const APP_STATUS_LABELS: Record<AppStatusKey, string> = {
  active: 'Actif',
  overdue: 'Impayé',
  locked: 'Verrouillé',
  off: 'Non activé',
};

export const APP_STATUS_CLASSES: Record<AppStatusKey, string> = {
  active: 'bg-green-100 text-green-800',
  overdue: 'bg-amber-100 text-amber-800',
  locked: 'bg-red-100 text-red-800',
  off: 'bg-slate-100 text-slate-500',
};

export const APP_STATUS_ORDER: AppStatusKey[] = ['active', 'overdue', 'locked', 'off'];

const lockDateFrom = (overdueSince: string | null | undefined, graceDays?: number): Date | null => {
  if (!overdueSince) return null;
  const d = new Date(overdueSince);
  if (isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + (graceDays || 0));
  return d;
};

const appStatus = (opts: {
  enabled?: boolean;
  billingOk?: boolean;
  overdueSince?: string | null;
  graceDays?: number;
  devicesDisabled?: boolean;
}): AppStatusKey => {
  if (!opts.enabled) return 'off';
  if (opts.devicesDisabled) return 'locked';
  if (!opts.billingOk) {
    const lockDate = lockDateFrom(opts.overdueSince, opts.graceDays);
    if (lockDate && new Date() > lockDate) return 'locked';
    return 'overdue';
  }
  return 'active';
};

export interface LicenseeAppStatuses {
  playground: AppStatusKey;
  go: AppStatusKey;
  spot: AppStatusKey;
}

export function licenseeAppStatuses(client: Client): LicenseeAppStatuses {
  return {
    // playground_enabled absent ⇒ ON (column defaults to 1).
    playground: appStatus({
      enabled: client.playground_enabled !== false,
      billingOk: client.billing_up_to_date,
      overdueSince: client.billing_overdue_since,
      graceDays: client.billing_grace_days,
      devicesDisabled: client.devices_disabled,
    }),
    go: appStatus({
      enabled: client.go_enabled,
      billingOk: client.go_subscription_active,
      overdueSince: client.go_billing_overdue_since,
      graceDays: client.go_billing_grace_days,
    }),
    spot: appStatus({
      enabled: client.spot_enabled,
      billingOk: client.spot_billing_ok,
      overdueSince: client.spot_billing_overdue_since,
      graceDays: client.spot_billing_grace_days,
    }),
  };
}

// Numeric dotted-version compare ("1.1.99" < "1.1.180"). Non-numeric parts count as 0.
export function compareVersions(a: string, b: string): number {
  const pa = a.trim().split('.').map((p) => parseInt(p, 10) || 0);
  const pb = b.trim().split('.').map((p) => parseInt(p, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
