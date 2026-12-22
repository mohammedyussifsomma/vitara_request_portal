'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { RequestRecord } from '@/domain/types';
import { declineRequestSchema, formatValidationError } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';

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
  const { lang } = useLanguage();
  const [reason, setReason] = useState('');
  const [complianceCheck, setComplianceCheck] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setComplianceCheck(Boolean(request?.complianceCheck));
    setError(null);
    setLoading(false);
  }, [request?.id, request?.complianceCheck]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request) return;
    setError(null);
    const parsed = declineRequestSchema.safeParse({
      requestId: request.id,
      reason,
      complianceCheck,
      complianceNote: complianceCheck ? reason.trim().slice(0, 500) : null,
    });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }

    setLoading(true);
    try {
      await onConfirm(parsed.data);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFrame
      open={Boolean(request)}
      onClose={onClose}
      labelledBy="decline-modal-title"
      maxWidthClass="max-w-md"
    >
      {request && (
        <>
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="font-mono-tabular text-xs font-semibold text-[var(--accent)]">
                {request.displayId}
              </span>
              <h3
                id="decline-modal-title"
                className="mt-0.5 font-serif-editorial text-xl font-medium text-[var(--text-primary)]"
              >
                {lang === 'fr' ? 'Refuser la demande' : 'Decline request'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={
                lang === 'fr'
                  ? 'Fermer la fenêtre de refus'
                  : 'Close decline dialog'
              }
              className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {lang === 'fr'
              ? 'Les demandes refusées restent visibles avec leur explication afin que chacun comprenne la décision.'
              : 'Declined requests remain visible in the tracker with their explanation so teams know why they will not proceed.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'fr' ? 'Raison du refus *' : 'Reason for declining *'}
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'ex. Impossible au regard des règles de protection des données Vitara...'
                    : 'e.g., Cannot proceed under Vitara data-handling rules...'
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={complianceCheck}
                onChange={(e) => setComplianceCheck(e.target.checked)}
                className="accent-[var(--accent)]"
              />
              {lang === 'fr'
                ? 'Marquer comme refusée pour motif de conformité / protection des données'
                : 'Mark as declined due to Compliance / Data-handling rule'}
            </label>

            {error && (
              <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] cursor-pointer"
              >
                {lang === 'fr' ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-full bg-[#b4232c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991b26] disabled:opacity-50 cursor-pointer"
              >
                {loading
                  ? lang === 'fr'
                    ? 'Refus en cours...'
                    : 'Declining...'
                  : lang === 'fr'
                    ? 'Refuser la demande'
                    : 'Decline request'}
              </button>
            </div>
          </form>
        </>
      )}
    </ModalFrame>
  );
}
