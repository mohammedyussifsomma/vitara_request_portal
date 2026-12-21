'use client';

import { useState } from 'react';
import { Bell, CheckCheck, ExternalLink, Flag } from 'lucide-react';
import type { PortalNotification } from '@/domain/types';
import { useLanguage } from './LanguageProvider';

interface NotificationsTabProps {
  notifications: PortalNotification[];
  isStaging?: boolean;
  isLive?: boolean;
  onMarkRead: (opts: {
    notificationId?: string;
    markAll?: boolean;
  }) => Promise<void>;
  onJumpToRequest: (requestId: string) => void;
  onError: (err: unknown) => void;
}

export function NotificationsTab({
  notifications,
  isStaging = false,
  isLive = false,
  onMarkRead,
  onJumpToRequest,
  onError,
}: NotificationsTabProps) {
  const { t, lang, formatDateTime } = useLanguage();
  const [filter, setFilter] = useState<'all' | 'unread' | 'unit' | 'watch'>(
    'all'
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const visible = notifications.filter((n) => {
    if (filter === 'unread') return !n.read;
    if (filter === 'unit') return n.type === 'unit_lead_review';
    if (filter === 'watch') return n.type !== 'unit_lead_review';
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  const safeMarkRead = async (opts: {
    notificationId?: string;
    markAll?: boolean;
  }) => {
    const key = opts.markAll ? 'all' : opts.notificationId ?? 'single';
    setBusyId(key);
    try {
      await onMarkRead(opts);
    } catch (err) {
      onError(err);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all', label: `${t('notifAll')} (${notifications.length})` },
            { key: 'unread', label: `${t('notifUnread')} (${unreadCount})` },
            { key: 'unit', label: t('notifUnit') },
            { key: 'watch', label: t('notifWatch') },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key as typeof filter)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                filter === tab.key
                  ? 'border-transparent bg-[var(--pill-active-bg)] text-[var(--pill-active-text)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            disabled={busyId === 'all'}
            onClick={() => void safeMarkRead({ markAll: true })}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50 cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            {t('markAllRead')}
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {visible.length === 0 ? (
          <div className="rounded-3xl surface-card p-10 text-center text-xs text-[var(--text-muted)]">
            {lang === 'fr'
              ? isStaging && !isLive
                ? 'Aucune alerte ici. Suivez une demande ou testez le rôle Chef d’unité.'
                : 'Aucune alerte dans cette vue. Suivez une demande pour recevoir ses mises à jour ici.'
              : isStaging && !isLive
                ? 'No alerts in this view. Watch any request or switch to the Unit Lead preview role to inspect alerts.'
                : 'No alerts in this view. Watch any request on the Requests tab to receive status and timing notifications here.'}
          </div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-4 transition-colors ${
                n.read
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  : 'border-[var(--accent-border)] bg-[var(--accent-soft)]'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="mt-0.5 shrink-0 rounded-2xl bg-[var(--bg-surface)] p-2.5 border border-[var(--border-subtle)]">
                  {n.type === 'unit_lead_review' ? (
                    <Flag className="h-4 w-4 text-[var(--status-warning-text)]" />
                  ) : (
                    <Bell className="h-4 w-4 text-[var(--accent)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {n.requestDisplayId}
                    </span>
                    <span className="font-medium text-[var(--text-secondary)]">
                      {n.requestTitle}
                    </span>
                    {!n.read && (
                      <span className="rounded-full bg-[var(--pill-active-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pill-active-text)]">
                        {lang === 'fr' ? 'NOUVEAU' : 'NEW'}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-primary)]">
                    {n.message}
                  </p>
                  <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {formatDateTime(n.createdAt)}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {!n.read && (
                  <button
                    type="button"
                    disabled={busyId === n.id}
                    onClick={() => void safeMarkRead({ notificationId: n.id })}
                    className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer"
                  >
                    {t('markRead')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!n.read) void safeMarkRead({ notificationId: n.id });
                    onJumpToRequest(n.requestId);
                  }}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--pill-active-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 cursor-pointer"
                >
                  {t('openRequest')}
                  <ExternalLink className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
