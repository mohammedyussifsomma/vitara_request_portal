'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { RequestRecord } from '@/domain/types';
import {
  formatValidationError,
  withdrawRequestSchema,
} from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';

interface WithdrawModalProps {
  request: RequestRecord | null;
  onClose: () => void;
  onConfirm: (input: {
    requestId: string;
    reason: string | null;
  }) => Promise<unknown>;
}

export function WithdrawModal({
  request,
  onClose,
  onConfirm,
}: WithdrawModalProps) {
  const { lang } = useLanguage();
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setReason('');
    setError(null);
    setLoading(false);
  }, [request?.id]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!request) return;
    setError(null);
    const parsed = withdrawRequestSchema.safeParse({
      requestId: request.id,
      reason: reason.trim() ? reason.trim() : null,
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
      labelledBy="withdraw-modal-title"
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
                id="withdraw-modal-title"
                className="mt-0.5 font-serif-editorial text-xl font-medium text-[var(--text-primary)]"
              >
                {lang === 'fr'
                  ? 'Retirer cette demande ?'
                  : 'Withdraw this request?'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={
                lang === 'fr'
                  ? 'Fermer la fenêtre de retrait'
                  : 'Close withdraw dialog'
              }
              className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            {lang === 'fr' ? (
              <>
                Son statut passera à <strong>Retirée</strong> afin que l’équipe
                produit ne la traite plus comme ouverte. La fiche et tout son
                historique restent visibles.
              </>
            ) : (
              <>
                Its status will move to <strong>Withdrawn</strong> so the
                product team does not reconsider it as open work. The record and
                full history remain visible.
              </>
            )}
          </p>

          <form onSubmit={handleConfirm} className="mt-4 space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between text-xs font-medium text-[var(--text-secondary)]">
                <label htmlFor="withdraw-reason-input">
                  {lang === 'fr' ? 'Raison (optionnelle)' : 'Optional reason'}
                </label>
                {reason.length > 400 && (
                  <span className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                    {reason.length}/500
                  </span>
                )}
              </div>
              <textarea
                id="withdraw-reason-input"
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  lang === 'fr'
                    ? 'ex. L’équipe a résolu ce besoin avec un export TreeSyt existant.'
                    : 'e.g., Team solved this using an existing TreeSyt export.'
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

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
                {lang === 'fr' ? 'Garder ouverte' : 'Keep open'}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] disabled:opacity-50 cursor-pointer"
              >
                {loading
                  ? lang === 'fr'
                    ? 'Retrait...'
                    : 'Withdrawing...'
                  : lang === 'fr'
                    ? 'Confirmer le retrait'
                    : 'Confirm withdrawal'}
              </button>
            </div>
          </form>
        </>
      )}
    </ModalFrame>
  );
}
