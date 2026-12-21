import React from 'react';
import { AlertCircle, CheckCircle2, Clock, Inbox, XCircle } from 'lucide-react';

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-[#151D2E] border border-slate-800/90 px-6 py-12 text-center flex flex-col items-center justify-center">
      <div className="w-11 h-11 rounded-lg bg-[#111827] border border-slate-800 flex items-center justify-center text-[#94A3B8] mb-4">
        {icon || <Inbox className="w-5 h-5" />}
      </div>
      <h3 className="text-base font-semibold text-[#F8FAFC]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#94A3B8] max-w-md leading-relaxed">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function CardGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl bg-[#151D2E] border border-slate-800/80 overflow-hidden animate-pulse"
        >
          <div className="aspect-[4/3] bg-[#111827]" />
          <div className="p-5 space-y-3">
            <div className="h-3 w-24 bg-slate-800 rounded" />
            <div className="h-5 w-3/4 bg-slate-800 rounded" />
            <div className="h-4 w-full bg-slate-800/70 rounded" />
            <div className="h-9 w-full bg-slate-800 rounded-lg mt-4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function StatusText({
  status,
}: {
  status: string;
}) {
  const normalized = status.toLowerCase();
  if (['active', 'paid', 'successful', 'delivered', 'accepted', 'resolved', 'confirmed', 'approved', 'verified'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#10B981] whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }
  if (['suspended', 'failed', 'cancelled', 'declined', 'out_of_stock', 'rejected', 'removed'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#EF4444] whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }
  if (['pending', 'processing', 'reviewing', 'draft', 'new', 'shipped', 'requested', 'pending_payment', 'payment_verification', 'pending_admin_approval'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        <span className="capitalize">{status.replace(/_/g, ' ')}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      <span className="capitalize">{status.replace(/_/g, ' ')}</span>
    </span>
  );
}
