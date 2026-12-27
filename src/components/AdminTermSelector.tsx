import React from 'react';
import { CalendarClock } from 'lucide-react';
import {
  ADMIN_TERM_PLANS,
  computeExpiryMsFromPlan,
  formatAdminPlanOption,
  formatAdminPlanPriceAzn,
  formatExpiryDateAz,
  getAdminPlanById,
  type AdminTermPlanId,
} from '../lib/adminPlans';

interface AdminTermSelectorProps {
  title: string;
  selectedPlanId: AdminTermPlanId;
  onChange: (planId: AdminTermPlanId) => void;
  accent?: 'amber' | 'violet';
}

export function AdminTermSelector({
  title,
  selectedPlanId,
  onChange,
  accent = 'amber',
}: AdminTermSelectorProps) {
  const selectedPlan =
    getAdminPlanById(selectedPlanId) || ADMIN_TERM_PLANS[4];
  const previewExpiry = formatExpiryDateAz(
    computeExpiryMsFromPlan(selectedPlan)
  );
  const activeRing =
    accent === 'violet'
      ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-200'
      : 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200';

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-zinc-800 dark:text-zinc-100">
          <CalendarClock
            className={`w-4 h-4 shrink-0 ${
              accent === 'violet' ? 'text-violet-500' : 'text-amber-500'
            }`}
          />
          <span>{title}</span>
        </div>
        <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400 tabular-nums">
          Bitmə: <strong className="text-zinc-800 dark:text-zinc-200">{previewExpiry}</strong>
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {ADMIN_TERM_PLANS.map((plan) => {
          const active = plan.id === selectedPlan.id;
          return (
            <button
              key={plan.id}
              type="button"
              onClick={() => onChange(plan.id)}
              className={`rounded-xl border px-2.5 py-2 text-left transition-all cursor-pointer tabular-nums ${
                active
                  ? `${activeRing} ring-1 ring-current/25`
                  : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-950 text-zinc-700 dark:text-zinc-200 hover:border-zinc-400 dark:hover:border-zinc-500'
              }`}
            >
              <div className="text-xs font-extrabold leading-tight">
                {plan.label}
              </div>
              <div
                className={`text-[11px] font-bold mt-0.5 ${
                  active
                    ? accent === 'violet'
                      ? 'text-violet-600 dark:text-violet-300'
                      : 'text-amber-700 dark:text-amber-300'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {formatAdminPlanPriceAzn(plan.priceAzn)}
              </div>
              <div className="text-[10px] font-semibold mt-0.5 text-emerald-700 dark:text-emerald-400 leading-tight">
                Limit: {formatAdminPlanPriceAzn(plan.maxSalesAzn)} ({plan.maxSalesVa.toLocaleString('az-AZ')} VA)
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface AdminTermInlineSelectProps {
  value: AdminTermPlanId;
  onChange: (planId: AdminTermPlanId) => void;
  ariaLabel: string;
}

export function AdminTermInlineSelect({
  value,
  onChange,
  ariaLabel,
}: AdminTermInlineSelectProps) {
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value as AdminTermPlanId)}
      className="min-h-[36px] px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none focus:border-amber-500 tabular-nums cursor-pointer"
    >
      {ADMIN_TERM_PLANS.map((plan) => (
        <option key={plan.id} value={plan.id}>
          {formatAdminPlanOption(plan)}
        </option>
      ))}
    </select>
  );
}
