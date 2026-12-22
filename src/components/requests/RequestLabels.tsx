'use client';

import { cn } from 'cn';
import { CircleCheck } from 'lucide-react';
import { translateStatus } from '@/domain/i18n';
import type { RequestRecord, RequestStatus } from '@/domain/types';
import { useLanguage } from '../LanguageProvider';

const STATUS_DOT: Record<RequestStatus, string> = {
  Submitted: 'bg-slate-400',
  'Under review': 'bg-amber-500',
  Backlog: 'bg-teal-500',
  Planned: 'bg-emerald-500',
  'In progress': 'bg-lime-500',
  Done: 'bg-green-700',
  Declined: 'bg-rose-500',
  Withdrawn: 'bg-stone-400',
};

export function StatusDot({ status }: { status: RequestStatus }) {
  return (
    <span
      aria-hidden="true"
      className={cn('size-2 shrink-0 rounded-full', STATUS_DOT[status])}
    />
  );
}

export function StatusLabel({
  status,
  className,
}: {
  status: RequestStatus;
  className?: string;
}) {
  const { lang } = useLanguage();
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <StatusDot status={status} />
      {translateStatus(status, lang)}
    </span>
  );
}

/** Committed dates must never read like estimates, so only they get the tick. */
export function TimingLabel({ request }: { request: RequestRecord }) {
  const { t } = useLanguage();
  if (request.timingType === 'committed') {
    return (
      <span className="inline-flex items-start gap-1.5 font-medium text-[var(--status-success-text)]">
        <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {t('committedPrefix')} {request.timingLabel}
        </span>
      </span>
    );
  }
  if (request.timingType === 'provisional') {
    return (
      <span>
        {t('estimatePrefix')} {request.timingLabel}
      </span>
    );
  }
  return <span className="text-muted-foreground">{t('notEstimated')}</span>;
}
