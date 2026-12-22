'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { computeDeterministicAlignment } from '@/domain/aiScoring';
import {
  REQUESTER_PRIORITIES,
  TEAMS,
  type AiSettings,
  type DecisionFramework,
  type RequestAttachmentImage,
  type RoadmapItem,
  type TeamName,
  type VisionConfig,
} from '@/domain/types';
import { createRequestSchema, formatValidationError } from '@/domain/validation';
import {
  translatePriority,
  translateTeam,
  translateTier,
} from '@/domain/i18n';
import { extractErrorMessage } from '@/lib/api';
import { draftRequestWithFirebaseAi } from '@/lib/firebaseAi';
import {
  formatFileSize,
  prepareRequestImageUpload,
} from '@/lib/imageUpload';
import { useLanguage } from './LanguageProvider';
import { Field, RequestDialog, UnitPicker } from './requests/RequestDialog';

interface SubmitRequestModalProps {
  open: boolean;
  onClose: () => void;
  vision: VisionConfig;
  hasLiveVision?: boolean;
  roadmap: RoadmapItem[];
  framework: DecisionFramework;
  aiSettings: AiSettings;
  isLive: boolean;
  prefill?: {
    title: string;
    problem: string;
    team: TeamName;
    priority?: string;
    visibility?: 'team' | 'restricted';
    source?: string;
  } | null;
  onSubmit: (input: {
    title: string;
    problem: string;
    team: TeamName;
    priority: string;
    visibility: 'team' | 'restricted';
    impactedUnits: TeamName[];
    source?: string;
    attachmentImage?: RequestAttachmentImage | null;
  }) => Promise<unknown>;
}

const MAX_UNITS = 6;

export function SubmitRequestModal({
  open,
  onClose,
  vision,
  hasLiveVision = true,
  roadmap,
  framework,
  aiSettings,
  isLive,
  prefill,
  onSubmit,
}: SubmitRequestModalProps) {
  const { lang } = useLanguage();
  const fr = lang === 'fr';
  const [roughIdea, setRoughIdea] = useState('');
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiDraftEngine, setAiDraftEngine] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [problem, setProblem] = useState('');
  const [team, setTeam] = useState<TeamName>('Ops');
  const [priority, setPriority] = useState<string>('Not yet assigned');
  const [visibility, setVisibility] = useState<'team' | 'restricted'>('team');
  const [impactedUnits, setImpactedUnits] = useState<TeamName[]>([]);
  const [attachmentImage, setAttachmentImage] =
    useState<RequestAttachmentImage | null>(null);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && prefill) {
      setTitle(prefill.title.slice(0, 160));
      setProblem(prefill.problem.slice(0, 3000));
      setTeam(prefill.team);
      setPriority(prefill.priority || 'Requester scored P1');
      setVisibility(prefill.visibility ?? 'team');
      setImpactedUnits([prefill.team]);
      setAiDraftEngine(
        prefill.source
          ? lang === 'fr'
            ? `Depuis ${prefill.source}`
            : `From ${prefill.source}`
          : lang === 'fr'
            ? 'Brouillon pré-rempli'
            : 'Prefilled Draft'
      );
      return;
    }
    if (!open) {
      setRoughIdea('');
      setAiDraftEngine(null);
      setTitle('');
      setProblem('');
      setTeam('Ops');
      setPriority('Not yet assigned');
      setVisibility('team');
      setImpactedUnits([]);
      setAttachmentImage(null);
      setImageProcessing(false);
      setImageError(null);
      setDragActive(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setError(null);
      setSubmitting(false);
    }
  }, [open, prefill, lang]);

  const livePreview = useMemo(() => {
    if (title.trim().length < 5 || problem.trim().length < 10) return null;
    return computeDeterministicAlignment(
      {
        title,
        problem,
        team,
        priority,
        requestedImpactedUnits: impactedUnits,
      },
      vision,
      roadmap,
      framework
    );
  }, [title, problem, team, priority, impactedUnits, vision, roadmap, framework]);

  const toggleUnit = (u: TeamName) => {
    setImpactedUnits((prev) => {
      if (prev.includes(u)) return prev.filter((x) => x !== u);
      if (prev.length >= MAX_UNITS) return prev;
      return [...prev, u];
    });
  };

  const handleImageFile = async (file: File | null | undefined) => {
    if (!file) return;
    setImageError(null);
    setImageProcessing(true);
    try {
      const prepared = await prepareRequestImageUpload(file, lang);
      setAttachmentImage(prepared);
    } catch (err) {
      setImageError(extractErrorMessage(err));
    } finally {
      setImageProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLFormElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const pasted = item.getAsFile();
        if (pasted) {
          e.preventDefault();
          void handleImageFile(pasted);
          return;
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = createRequestSchema.safeParse({
      title,
      problem,
      team,
      priority,
      visibility,
      impactedUnits,
      source: prefill?.source || 'VitaraRequestPortal',
      attachmentImage,
    });
    if (!parsed.success) {
      setError(formatValidationError(parsed.error.issues[0]?.message, lang));
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(parsed.data);
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const fillFromRoughIdea = async () => {
    setAiDrafting(true);
    setError(null);
    try {
      const res = await draftRequestWithFirebaseAi(
        roughIdea,
        vision,
        roadmap,
        framework,
        aiSettings,
        isLive && visibility !== 'restricted',
        lang
      );
      setTitle(res.title);
      setProblem(res.problem);
      setTeam(res.team);
      setPriority(res.priority);
      setImpactedUnits(res.impactedUnits.slice(0, MAX_UNITS));
      setAiDraftEngine(
        visibility === 'restricted'
          ? lang === 'fr'
            ? 'Vitara IA (Local · Confidentiel)'
            : 'Vitara AI (Local · Confidential)'
          : res.engine
      );
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setAiDrafting(false);
    }
  };

  if (!open) return null;

  return (
    <RequestDialog
      onClose={onClose}
      title={fr ? 'Soumettre une nouvelle demande' : 'Submit a new request'}
      description={
        fr
          ? 'Vous recevrez un numéro de demande. Les chefs des unités concernées seront notifiés.'
          : 'You will get a request number, and the leads of affected units will be notified.'
      }
      closeLabel={
        fr ? 'Fermer la fenêtre de soumission' : 'Close submit request dialog'
      }
      className="sm:max-w-2xl"
    >
      <form onSubmit={handleSubmit} onPaste={handlePaste} className="space-y-5">
        <Field
          label={
            fr
              ? 'Partir d’un message (facultatif)'
              : 'Start from a message (optional)'
          }
          hint={
            aiDraftEngine ??
            (fr
              ? 'L’IA remplit le formulaire. Vérifiez-le avant d’envoyer.'
              : 'AI fills in the form below. Check it before you submit.')
          }
          className="border-b pb-5"
        >
          {(id) => (
            <div className="flex gap-2">
              <Input
                id={id}
                type="text"
                value={roughIdea}
                onChange={(e) => setRoughIdea(e.target.value)}
                placeholder={
                  fr
                    ? 'Collez un message ou une idée...'
                    : 'Paste a message or idea...'
                }
              />
              <Button
                type="button"
                variant="outline"
                disabled={aiDrafting || roughIdea.trim().length < 5}
                onClick={() => void fillFromRoughIdea()}
              >
                {aiDrafting
                  ? fr
                    ? 'Rédaction...'
                    : 'Drafting...'
                  : fr
                    ? 'Pré-remplir'
                    : 'Auto-fill'}
              </Button>
            </div>
          )}
        </Field>

        <Field label={fr ? 'Titre de la demande *' : 'Request title *'}>
          {(id) => (
            <Input
              id={id}
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                fr
                  ? 'ex. Améliorer le rapprochement d’inventaire entre TreeSyt et Finance'
                  : 'e.g., Improve inventory reconciliation across TreeSyt and Finance'
              }
            />
          )}
        </Field>

        <Field
          label={
            fr
              ? 'Problème ou besoin opérationnel *'
              : 'Problem or operational need *'
          }
        >
          {(id) => (
            <Textarea
              id={id}
              required
              rows={4}
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              placeholder={
                fr
                  ? 'Expliquez ce qui pose problème ou manque aujourd’hui, le processus touché et l’impact...'
                  : 'Explain what is broken or missing today, which workflow is affected, and the business impact...'
              }
              className="min-h-28"
            />
          )}
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={fr ? 'Équipe demandeuse *' : 'Requesting team *'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={team}
                onChange={(e) => setTeam(e.target.value as TeamName)}
              >
                {TEAMS.map((t) => (
                  <option key={t} value={t}>
                    {translateTeam(t, lang)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>

          <Field label={fr ? 'Priorité demandeur' : 'Your priority'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
              >
                {REQUESTER_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {translatePriority(p, lang)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>

          <Field label={fr ? 'Visibilité' : 'Visibility'}>
            {(id) => (
              <NativeSelect
                id={id}
                wrapperClassName="w-full"
                value={visibility}
                onChange={(e) =>
                  setVisibility(e.target.value as 'team' | 'restricted')
                }
              >
                <option value="team">
                  {fr ? 'Toute l’équipe (Par défaut)' : 'Team-wide (Default)'}
                </option>
                <option value="restricted">
                  {fr
                    ? 'Restreinte (Demandeur + Produit + Chefs d’unité)'
                    : 'Restricted (Owner + Product + Unit Leads)'}
                </option>
              </NativeSelect>
            )}
          </Field>
        </div>

        <UnitPicker
          label={
            fr ? 'Autres unités concernées à notifier' : 'Other affected units to notify'
          }
          options={TEAMS.map((u) => ({
            value: u,
            label: translateTeam(u, lang),
          }))}
          selected={impactedUnits}
          max={MAX_UNITS}
          onToggle={toggleUnit}
        />

        {/* Optional Image / Screenshot Upload */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <label
              htmlFor="request-image-upload"
              className="font-medium text-[var(--text-primary)]"
            >
              {fr
                ? 'Capture d’écran ou photo (facultatif)'
                : 'Screenshot or photo (optional)'}
            </label>
            <span className="text-xs text-muted-foreground">
              {fr ? 'PNG, JPG ou WebP · max. 10 Mo' : 'PNG, JPG, or WebP · up to 10 MB'}
            </span>
          </div>

          <input
            ref={fileInputRef}
            id="request-image-upload"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => void handleImageFile(e.target.files?.[0])}
          />

          {attachmentImage ? (
            <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 sm:flex-row sm:items-center">
              <img
                src={attachmentImage.dataUrl}
                alt={attachmentImage.fileName}
                className="h-24 w-full shrink-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] object-contain sm:w-32"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {attachmentImage.fileName}
                </p>
                <p className="font-mono-tabular text-[11px] text-[var(--text-muted)]">
                  {formatFileSize(attachmentImage.sizeBytes)} ·{' '}
                  {attachmentImage.mimeType.replace('image/', '').toUpperCase()}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={imageProcessing}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {fr ? 'Remplacer' : 'Replace'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={imageProcessing}
                    onClick={() => {
                      setAttachmentImage(null);
                      setImageError(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 className="size-3" />
                    {fr ? 'Retirer' : 'Remove'}
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                void handleImageFile(e.dataTransfer.files?.[0]);
              }}
              className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-5 text-center transition-colors ${
                dragActive
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]/60'
              }`}
            >
              <ImagePlus className="h-5 w-5 text-[var(--accent)]" />
              <div className="space-y-0.5 text-xs">
                <p className="font-medium text-[var(--text-primary)]">
                  {imageProcessing
                    ? fr
                      ? 'Préparation de l’image...'
                      : 'Preparing image...'
                    : fr
                      ? 'Glissez une image ici, collez une capture, ou choisissez un fichier'
                      : 'Drag an image here, paste a screenshot, or choose a file'}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {fr
                    ? 'Optimisée automatiquement pour un chargement rapide. Jamais envoyée à une IA externe.'
                    : 'Automatically optimized for fast loading. Never sent to external AI.'}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={imageProcessing}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="size-3.5" />
                {fr ? 'Choisir une image' : 'Choose image'}
              </Button>
            </div>
          )}

          {imageError && (
            <Alert variant="danger">
              <AlertDescription>{imageError}</AlertDescription>
            </Alert>
          )}
        </div>

        {livePreview && (
          <div className="space-y-1 rounded-lg border bg-muted/50 p-3 text-sm">
            {isLive && !hasLiveVision ? (
              <p className="text-muted-foreground">
                {fr
                  ? 'Votre demande sera évaluée par rapport à la Vision et à la Feuille de route dès sa soumission.'
                  : 'Your request will be scored against the Company Vision and Roadmap when you submit it.'}
              </p>
            ) : (
              <>
                <p className="flex flex-wrap justify-between gap-2 font-medium">
                  <span>
                    {fr ? 'Alignement estimé' : 'Estimated alignment'}
                  </span>
                  <span className="tabular-nums">
                    {livePreview.alignmentScore}/100 ·{' '}
                    {translateTier(livePreview.alignmentTier, lang)}
                  </span>
                </p>
                <p className="text-muted-foreground">{livePreview.rationale}</p>
                {livePreview.impactedUnits.length > 0 && (
                  <p className="text-muted-foreground">
                    {fr
                      ? 'Unités détectées automatiquement :'
                      : 'Units detected automatically:'}{' '}
                    {livePreview.impactedUnits
                      .map((u) => translateTeam(u, lang))
                      .join(', ')}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {error && (
          <Alert variant="danger">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {fr ? 'Annuler' : 'Cancel'}
          </Button>
          <Button type="submit" disabled={submitting || imageProcessing}>
            {submitting
              ? fr
                ? 'Évaluation et envoi...'
                : 'Submitting...'
              : fr
                ? 'Soumettre la demande'
                : 'Submit request'}
          </Button>
        </DialogFooter>
      </form>
    </RequestDialog>
  );
}
