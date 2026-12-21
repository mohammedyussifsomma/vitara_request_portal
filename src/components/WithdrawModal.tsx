'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { RequestRecord } from '@/domain/types';
import { extractErrorMessage } from '@/lib/api';

interface WithdrawModalProps {
  request: RequestRecord | null;
  onClose: () => void;
  onConfirm: (input: { requestId: string; reason: string | null }) => Promise<unknown>;
}

export function WithdrawModal({
  request,
  onClose,
  onConfirm,
}: WithdrawModalProps) {
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!request) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await onConfirm({
        requestId: request.id,
        reason: reason.trim() ? reason.trim() : null,
      });
      setReason('');
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl surface-card p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
              {request.displayId}
            </span>
            <h3 className="mt-0.5 font-serif-editorial text-xl font-medium text-[var(--text-primary)]">
              Withdraw this request?
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          Its status will move to <strong>Withdrawn</strong> so the product team does not reconsider it as open work. The record and full history remain visible.
        </p>

        <form onSubmit={handleConfirm} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Optional reason
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Team solved this using an existing TreeSyt export."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-400">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
            >
              Keep open
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Withdrawing...' : 'Confirm withdrawal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
