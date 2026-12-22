'use client';

import { useEffect, useState } from 'react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogFooter } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { RequestRecord } from '@/domain/types';
import { declineRequestSchema, formatValidationError } from '@/domain/validation';
import { extractErrorMessage } from '@/lib/api';
import { useLanguage } from './LanguageProvider';
import { Field, RequestDialog } from './requests/RequestDialog';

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
  const fr = lang === 'fr';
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

  if (!request) return null;

  return (
    <RequestDialog
      onClose={onClose}
      title={fr ? `Refuser ${request.displayId}` : `Decline ${request.displayId}`}
      description={
        fr
          ? 'Les demandes refusées restent visibles avec leur explication afin que chacun comprenne la décision.'
          : 'Declined requests stay visible with their explanation, so teams know why they will not proceed.'
      }
      closeLabel={fr ? 'Fermer la fenêtre de refus' : 'Close decline dialog'}
      className="sm:max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label={fr ? 'Raison du refus *' : 'Reason for declining *'}>
          {(id) => (
            <Textarea
              id={id}
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                fr
                  ? 'ex. Impossible au regard des règles de protection des données Vitara...'
                  : 'e.g., Cannot proceed under Vitara data-handling rules...'
              }
            />
          )}
        </Field>

        <Label className="items-start leading-snug font-normal">
          <Checkbox
            checked={complianceCheck}
            onCheckedChange={(checked) => setComplianceCheck(checked === true)}
          />
          {fr
            ? 'Marquer comme refusée pour motif de conformité / protection des données'
            : 'Mark as declined due to Compliance / Data-handling rule'}
        </Label>

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {fr ? 'Annuler' : 'Cancel'}
          </Button>
          <Button type="submit" variant="destructive" disabled={loading}>
            {loading
              ? fr
                ? 'Refus en cours...'
                : 'Declining...'
              : fr
                ? 'Refuser la demande'
                : 'Decline request'}
          </Button>
        </DialogFooter>
      </form>
    </RequestDialog>
  );
}
