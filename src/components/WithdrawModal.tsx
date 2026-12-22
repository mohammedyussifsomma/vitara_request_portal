'use client';

import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import type { RequestRecord } from '@/domain/types';
import {
  formatValidationError,
  withdrawRequestSchema,
} from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { Field, RequestDialog } from './requests/RequestDialog';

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
  const fr = lang === 'fr';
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

  if (!request) return null;

  return (
    <RequestDialog
      onClose={onClose}
      title={fr ? `Retirer ${request.displayId} ?` : `Withdraw ${request.displayId}?`}
      description={
        fr
          ? 'Son statut passera à Retirée et l’équipe produit ne la traitera plus comme ouverte. La fiche et son historique restent visibles.'
          : 'Its status will change to Withdrawn, and the product team will stop treating it as open work. The record and its history stay visible.'
      }
      closeLabel={fr ? 'Fermer la fenêtre de retrait' : 'Close withdraw dialog'}
      className="sm:max-w-md"
    >
      <form onSubmit={handleConfirm} className="space-y-4">
        <Field
          label={fr ? 'Raison (facultative)' : 'Reason (optional)'}
          hint={reason.length > 400 ? `${reason.length}/500` : undefined}
        >
          {(id) => (
            <Textarea
              id={id}
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                fr
                  ? 'ex. L’équipe a résolu ce besoin avec un export TreeSyt existant.'
                  : 'e.g., Team solved this using an existing TreeSyt export.'
              }
            />
          )}
        </Field>

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {fr ? 'Garder ouverte' : 'Keep open'}
          </Button>
          <Button type="submit" disabled={loading}>
            {loading
              ? fr
                ? 'Retrait...'
                : 'Withdrawing...'
              : fr
                ? 'Confirmer le retrait'
                : 'Confirm withdrawal'}
          </Button>
        </DialogFooter>
      </form>
    </RequestDialog>
  );
}
