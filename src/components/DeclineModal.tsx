'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import type { RequestRecord } from '@/domain/types';
import { declineRequestSchema } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';

interface DeclineModalProps {
  request: RequestRecord | null;
  onClose: () => void;
  onConfirm: (input: {
    requestId: string;
    reason: string;
    complianceCheck?: boolean;
    complianceNote?: string | null;
  }) => Promise<unknown>;
}

export function DeclineModal({
  request,
  onClose,
  onConfirm,
}: DeclineModalProps) {
  const [reason, setReason] = useState('');
  const [complianceCheck, setComplianceCheck] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!request) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = declineRequestSchema.safeParse({
      requestId: request.id,
      reason,
      complianceCheck,
      complianceNote: complianceCheck ? reason : null,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Provide a clear reason.');
      return;
    }

    setLoading(true);
    try {
      await onConfirm(parsed.data);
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
              Decline request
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

        <p className="mt-2 text-xs text-[var(--text-secondary)]">
          Declined requests remain visible in the tracker with their explanation so teams know why they will not proceed.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Reason for declining *
            </label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Cannot proceed under Vitara data-handling rules..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={complianceCheck}
              onChange={(e) => setComplianceCheck(e.target.checked)}
            />
            Mark as declined due to Compliance / Data-handling rule
          </label>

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
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-red-500 px-4 py-2 text-xs font-semibold text-white hover:bg-red-600 disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Declining...' : 'Decline request'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
