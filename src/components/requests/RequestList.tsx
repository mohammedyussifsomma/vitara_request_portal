'use client';

import { cn } from 'cn';
import { Bell, BellRing } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { getSignalExplanation } from '@/domain/explanations';
import { translateTeam } from '@/domain/i18n';
import { isOpenStatus, type computeNeedsUpdate } from '@/domain/staleness';
import type { RequestRecord } from '@/domain/types';
import { useLanguage } from '../LanguageProvider';
import { StatusLabel, TimingLabel } from './RequestLabels';

type Staleness = ReturnType<typeof computeNeedsUpdate>;

export interface RequestListProps {
  requests: RequestRecord[];
  stalenessById: Map<string, Staleness>;
  personaUid: string;
  busyWatchId: string | null;
  onSelect: (id: string) => void;
  onToggleWatch: (id: string) => void;
}

function WatchButton({
  request,
  watching,
  busy,
  onToggle,
  className,
}: {
  request: RequestRecord;
  watching: boolean;
  busy: boolean;
  onToggle: () => void;
  className?: string;
}) {
  const { lang } = useLanguage();
  const label = watching
    ? lang === 'fr'
      ? `Ne plus suivre ${request.displayId}`
      : `Stop watching ${request.displayId}`
    : lang === 'fr'
      ? `Suivre ${request.displayId}`
      : `Watch ${request.displayId}`;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      disabled={busy}
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        watching ? 'text-primary hover:text-primary' : 'text-muted-foreground',
        className
      )}
    >
      {watching ? <BellRing /> : <Bell />}
    </Button>
  );
}

function RequestFlags({
  request,
  staleness,
}: {
  request: RequestRecord;
  staleness?: Staleness;
}) {
  const { lang, t } = useLanguage();
  const pendingUnits = isOpenStatus(request.status)
    ? request.impactedUnits.filter((u) => u.status === 'pending').length
    : 0;
  if (!staleness?.needed && !request.complianceCheck && pendingUnits === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {staleness?.needed && (
        <Badge
          variant="warning"
          title={
            staleness.reason ?? getSignalExplanation('needs_update', lang).body
          }
        >
          {t('updateNeededBadge')}
        </Badge>
      )}
      {request.complianceCheck && (
        <Badge
          variant="danger"
          title={
            request.complianceNote ??
            getSignalExplanation('compliance', lang).body
          }
        >
          {t('complianceBadge')}
        </Badge>
      )}
      {pendingUnits > 0 && (
        <span className="text-xs text-muted-foreground">
          {lang === 'fr'
            ? `${pendingUnits} validation${pendingUnits > 1 ? 's' : ''} en attente`
            : `${pendingUnits} unit check${pendingUnits > 1 ? 's' : ''} pending`}
        </span>
      )}
    </div>
  );
}

export function RequestTable({
  requests,
  stalenessById,
  personaUid,
  busyWatchId,
  onSelect,
  onToggleWatch,
}: RequestListProps) {
  const { lang, t, formatDate } = useLanguage();
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/60 hover:bg-muted/60">
            <TableHead className="w-24 pl-4">ID</TableHead>
            <TableHead className="min-w-64">
              {lang === 'fr' ? 'Demande' : 'Request'}
            </TableHead>
            <TableHead className="w-44">
              {lang === 'fr' ? 'Statut' : 'Status'}
            </TableHead>
            <TableHead className="w-64">
              {lang === 'fr' ? 'Délai prévu' : 'When to expect it'}
            </TableHead>
            <TableHead className="w-32">
              {lang === 'fr' ? 'Mise à jour' : 'Updated'}
            </TableHead>
            <TableHead className="w-14 pr-4">
              <span className="sr-only">{t('sigWatching')}</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((request) => (
            <TableRow
              key={request.id}
              data-request-id={request.displayId}
              onClick={() => onSelect(request.id)}
              className="cursor-pointer"
            >
              <TableCell className="py-3 pl-4 align-top text-muted-foreground tabular-nums">
                {request.displayId}
              </TableCell>
              <TableCell className="space-y-1.5 py-3 align-top whitespace-normal">
                <div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(request.id);
                    }}
                    className="cursor-pointer rounded-sm text-left font-medium outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    {request.title}
                  </button>
                  <div className="mt-0.5 text-muted-foreground">
                    {request.requesterName} · {translateTeam(request.team, lang)}
                  </div>
                </div>
                <RequestFlags
                  request={request}
                  staleness={stalenessById.get(request.id)}
                />
              </TableCell>
              <TableCell className="py-3 align-top">
                <StatusLabel status={request.status} />
              </TableCell>
              <TableCell className="py-3 align-top whitespace-normal">
                <TimingLabel request={request} />
                {request.timingType === 'not_estimated' &&
                  request.nextReview && (
                    <div className="mt-0.5 text-muted-foreground">
                      {t('reviewPrefix')} {request.nextReview}
                    </div>
                  )}
              </TableCell>
              <TableCell className="py-3 align-top text-muted-foreground">
                {formatDate(request.latestUpdateAt)}
              </TableCell>
              <TableCell className="py-2 pr-4 align-top">
                <WatchButton
                  request={request}
                  watching={request.watchers.includes(personaUid)}
                  busy={busyWatchId === request.id}
                  onToggle={() => onToggleWatch(request.id)}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function RequestCards({
  requests,
  stalenessById,
  personaUid,
  busyWatchId,
  onSelect,
  onToggleWatch,
}: RequestListProps) {
  const { lang, t, formatDate } = useLanguage();
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
      {requests.map((request) => (
        <article
          key={request.id}
          data-request-id={request.displayId}
          className="relative flex flex-col gap-3 rounded-lg border bg-card p-4 text-sm hover:bg-muted/50"
        >
          <div className="pr-8">
            <p className="text-muted-foreground tabular-nums">
              {request.displayId} · {translateTeam(request.team, lang)}
            </p>
            <h2 className="mt-1 font-medium">
              <button
                type="button"
                onClick={() => onSelect(request.id)}
                className="line-clamp-2 cursor-pointer text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50"
              >
                {request.title}
              </button>
            </h2>
          </div>
          <RequestFlags
            request={request}
            staleness={stalenessById.get(request.id)}
          />
          <div className="mt-auto space-y-1">
            <StatusLabel status={request.status} />
            <div>
              <TimingLabel request={request} />
            </div>
            <p className="text-xs text-muted-foreground">
              {request.timingType === 'not_estimated' && request.nextReview
                ? `${t('reviewPrefix')} ${request.nextReview}`
                : `${t('updatedPrefix')} ${formatDate(request.latestUpdateAt)}`}
            </p>
          </div>
          <WatchButton
            request={request}
            watching={request.watchers.includes(personaUid)}
            busy={busyWatchId === request.id}
            onToggle={() => onToggleWatch(request.id)}
            className="absolute top-3 right-3"
          />
        </article>
      ))}
    </div>
  );
}
