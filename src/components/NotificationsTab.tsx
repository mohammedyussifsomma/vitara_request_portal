'use client';

import { useState } from 'react';
import { Bell, CheckCheck, ExternalLink, Flag } from 'lucide-react';
import type { PortalNotification } from '@/domain/types';

interface NotificationsTabProps {
  notifications: PortalNotification[];
  onMarkRead: (opts: { notificationId?: string; markAll?: boolean }) => Promise<void>;
  onJumpToRequest: (requestId: string) => void;
}

export function NotificationsTab({
  notifications,
  onMarkRead,
  onJumpToRequest,
}: NotificationsTabProps) {
  const [filter, setFilter] = useState<'all' | 'unread' | 'unit' | 'watch'>(
    'all'
  );

  const visible = notifications.filter((n) => {
    if (filter === 'unread') return !n.read;
    if (filter === 'unit') return n.type === 'unit_lead_review';
    if (filter === 'watch') return n.type !== 'unit_lead_review';
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'all', label: `All (${notifications.length})` },
            { key: 'unread', label: `Unread (${unreadCount})` },
            { key: 'unit', label: 'Unit Lead Checks' },
            { key: 'watch', label: 'Watched Request Evolution' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key as typeof filter)}
              className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${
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
            onClick={() => onMarkRead({ markAll: true })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {visible.length === 0 ? (
          <div className="rounded-2xl surface-card p-10 text-center text-xs text-[var(--text-muted)]">
            No notifications in this view. Watch a request or switch to the Unit Lead persona in Sandbox to inspect alerts.
          </div>
        ) : (
          visible.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 transition-colors ${
                n.read
                  ? 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                  : 'border-[var(--accent)]/40 bg-[var(--accent)]/5'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 rounded-xl bg-[var(--bg-elevated)] p-2">
                  {n.type === 'unit_lead_review' ? (
                    <Flag className="h-4 w-4 text-amber-400" />
                  ) : (
                    <Bell className="h-4 w-4 text-[var(--accent)]" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono-tabular font-semibold text-[var(--text-primary)]">
                      {n.requestDisplayId}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {n.requestTitle}
                    </span>
                    {!n.read && (
                      <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-contrast)]">
                        NEW
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-primary)]">
                    {n.message}
                  </p>
                  <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                    {new Date(n.createdAt).toLocaleString()}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead({ notificationId: n.id })}
                    className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    Mark read
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (!n.read) void onMarkRead({ notificationId: n.id });
                    onJumpToRequest(n.requestId);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--bg-elevated)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  Open request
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
