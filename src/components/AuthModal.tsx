'use client';

import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { FlaskConical, MailCheck, ShieldCheck, UserCheck, X } from 'lucide-react';
import { translateRole, translateTeam } from '@/domain/i18n';
import {
  STAGING_DUMMY_ACCOUNTS,
  STAGING_DUMMY_PASSWORD,
} from '@/domain/seedData';
import { formatAuthError } from '@/domain/validation';
import {
  firebaseAuth,
  googleProvider,
  hasFirebaseConfig,
} from '@/lib/firebase';
import { LanguageSelect, useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  activeDummyAccountId?: string | null;
  onStagingDummyLogin?: (accountId: string) => void;
  onStagingDummyEmailLogin?: (
    email: string,
    password: string
  ) => { ok: boolean; error?: string };
}

const ALLOWED_DOMAINS = ['@vitara.ag', '@sommalife.com'];

function isAllowedWorkEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return ALLOWED_DOMAINS.some((domain) => lower.endsWith(domain));
}

export function AuthModal({
  open,
  onClose,
  activeDummyAccountId,
  onStagingDummyLogin,
  onStagingDummyEmailLogin,
}: AuthModalProps) {
  const { t, lang } = useLanguage();
  const [authTab, setAuthTab] = useState<'dummy' | 'live'>(
    process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' ? 'dummy' : 'live'
  );
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [dummyEmail, setDummyEmail] = useState(
    process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' ? 'tester@vitara.ag' : ''
  );
  const [dummyPassword, setDummyPassword] = useState(
    process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging'
      ? STAGING_DUMMY_PASSWORD
      : ''
  );
  const [dummyError, setDummyError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (!open) {
      setAuthTab(
        process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' ? 'dummy' : 'live'
      );
      setMode('signin');
      setName('');
      setEmail('');
      setPassword('');
      setDummyError(null);
      setError(null);
      setVerificationSent(false);
      setResetSent(false);
      setLoading(false);
    }
  }, [open]);

  const handleGoogle = async () => {
    if (!firebaseAuth) return;
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(firebaseAuth, googleProvider);
      onClose();
    } catch (err) {
      const msg = formatAuthError(err, lang);
      if (msg) setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseAuth) return;
    setError(null);
    setVerificationSent(false);
    setResetSent(false);

    const normalizedEmail = email.trim().toLowerCase();

    if (mode === 'reset') {
      if (!normalizedEmail) {
        setError(
          lang === 'fr'
            ? 'Veuillez saisir votre adresse e-mail professionnelle.'
            : 'Please enter your work email address.'
        );
        return;
      }
      setLoading(true);
      try {
        await sendPasswordResetEmail(firebaseAuth, normalizedEmail);
        setResetSent(true);
      } catch (err) {
        const msg = formatAuthError(err, lang);
        if (msg) setError(msg);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'signup' && !isAllowedWorkEmail(normalizedEmail)) {
      setError(
        lang === 'fr'
          ? 'L’inscription nécessite une adresse vérifiée @vitara.ag ou @sommalife.com.'
          : 'Self-registration requires a verified @vitara.ag or @sommalife.com work email.'
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(
          firebaseAuth,
          normalizedEmail,
          password
        );
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim() });
          await cred.user.reload();
        }
        await sendEmailVerification(cred.user);
        await signOut(firebaseAuth);
        setVerificationSent(true);
      } else {
        const cred = await signInWithEmailAndPassword(
          firebaseAuth,
          normalizedEmail,
          password
        );
        if (!cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // Rate-limited
          }
          await signOut(firebaseAuth);
          setVerificationSent(true);
          return;
        }
        onClose();
      }
    } catch (err) {
      const msg = formatAuthError(err, lang);
      if (msg) setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleDummyEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      process.env.NEXT_PUBLIC_PORTAL_ENV !== 'staging' ||
      !onStagingDummyEmailLogin
    ) {
      return;
    }
    setDummyError(null);
    const res = onStagingDummyEmailLogin(dummyEmail, dummyPassword);
    if (!res.ok) {
      setDummyError(res.error ?? 'Could not sign in to test account.');
      return;
    }
    onClose();
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      labelledBy="auth-modal-title"
      maxWidthClass={
        process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' && authTab === 'dummy'
          ? 'max-w-xl'
          : 'max-w-md'
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-success">
            {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' &&
            authTab === 'dummy' ? (
              <FlaskConical className="h-3.5 w-3.5" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' &&
            authTab === 'dummy'
              ? t('stagingTestLogin')
              : lang === 'fr'
                ? 'Accès Vitara vérifié'
                : 'Verified Vitara Access'}
          </div>
          <div className="mt-3 flex items-center gap-2.5">
            <img
              src="/brand/vitara-app-icon.png"
              alt="Vitara icon"
              className="h-8 w-8 rounded-lg"
            />
            <h2
              id="auth-modal-title"
              className="font-serif-editorial text-2xl font-medium text-[var(--text-primary)]"
            >
              {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' &&
              authTab === 'dummy'
                ? t('stagingTestLogin')
                : lang === 'fr'
                  ? 'Connexion à Vitara'
                  : 'Sign in to Vitara'}
            </h2>
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' &&
            authTab === 'dummy'
              ? t('stagingTestLoginSub')
              : t('authSub')}
          </p>
          <div className="mt-3 max-w-[230px]">
            <LanguageSelect />
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={
            lang === 'fr'
              ? 'Fermer la fenêtre de connexion'
              : 'Close sign in dialog'
          }
          className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Staging-only switcher between Dummy Test Login & Live Work Account */}
      {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' && (
        <div className="mt-4 flex rounded-xl bg-[var(--bg-elevated)] p-1 text-xs">
          <button
            type="button"
            onClick={() => setAuthTab('dummy')}
            className={`flex-1 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
              authTab === 'dummy'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {lang === 'fr' ? 'Comptes de test (Staging)' : 'Test Accounts (Staging)'}
          </button>
          <button
            type="button"
            onClick={() => setAuthTab('live')}
            className={`flex-1 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
              authTab === 'live'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-muted)]'
            }`}
          >
            {lang === 'fr' ? 'Compte Vitara réel' : 'Real Vitara Account'}
          </button>
        </div>
      )}

      {/* STAGING-ONLY DUMMY LOGIN PANEL */}
      {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' &&
      authTab === 'dummy' ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            {STAGING_DUMMY_ACCOUNTS.map((acct) => {
              const isCurrent = activeDummyAccountId === acct.id;
              return (
                <button
                  key={acct.id}
                  type="button"
                  onClick={() => {
                    onStagingDummyLogin?.(acct.id);
                    onClose();
                  }}
                  className={`flex flex-col justify-between rounded-2xl border p-3 text-left transition-all card-interactive cursor-pointer ${
                    isCurrent
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {acct.displayName}
                      </span>
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold badge-accent">
                        {translateRole(acct.role, lang)}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono-tabular text-[10px] text-[var(--text-muted)]">
                      {acct.email}
                      {acct.unit ? ` · ${translateTeam(acct.unit, lang)}` : ''}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                      {lang === 'fr' ? acct.taglineFr : acct.taglineEn}
                    </p>
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent)]">
                    <UserCheck className="h-3.5 w-3.5" />
                    {isCurrent
                      ? lang === 'fr'
                        ? 'Compte actif'
                        : 'Currently active'
                      : lang === 'fr'
                        ? 'Utiliser ce compte'
                        : 'Sign in with 1 click'}
                  </div>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={handleDummyEmailSubmit}
            className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
              <span className="font-semibold text-[var(--text-primary)]">
                {lang === 'fr'
                  ? 'Ou tester le formulaire e-mail / mot de passe'
                  : 'Or try the dummy email & password login'}
              </span>
              <span className="font-mono-tabular text-[10px] text-[var(--text-muted)]">
                {lang === 'fr' ? 'Mot de passe :' : 'Password:'}{' '}
                <strong>{STAGING_DUMMY_PASSWORD}</strong>
              </span>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <input
                type="email"
                required
                value={dummyEmail}
                onChange={(e) => setDummyEmail(e.target.value)}
                placeholder={
                  process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging'
                    ? 'tester@vitara.ag'
                    : ''
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
              <input
                type="password"
                required
                value={dummyPassword}
                onChange={(e) => setDummyPassword(e.target.value)}
                placeholder={STAGING_DUMMY_PASSWORD}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            {dummyError && (
              <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                {dummyError}
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] hover:opacity-90 btn-tactile cursor-pointer"
            >
              {lang === 'fr'
                ? 'Se connecter en compte test'
                : 'Sign in with Test Credentials'}
            </button>
          </form>
        </div>
      ) : !hasFirebaseConfig ? (
        <div className="mt-4 rounded-xl p-3 text-xs badge-warning">
          {lang === 'fr'
            ? 'La connexion n’est pas disponible ici. Continuez en mode Aperçu.'
            : 'Sign-in is unavailable here. Continue using Preview Mode.'}
        </div>
      ) : verificationSent ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-2xl p-4 text-xs badge-success space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <MailCheck className="h-4 w-4 shrink-0" />
              {t('verifySentTitle')}: {email.trim()}
            </div>
            <p className="leading-relaxed">{t('verifySentBody')}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-full bg-[var(--pill-active-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
          >
            {lang === 'fr' ? 'Terminé' : 'Done'}
          </button>
        </div>
      ) : (
        <div className="mt-5 space-y-4">
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogle}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--pill-active-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--pill-active-text)] transition-opacity hover:opacity-90 disabled:opacity-50 btn-tactile cursor-pointer"
          >
            {loading ? t('connecting') : t('continueGoogle')}
          </button>

          <div className="flex items-center gap-3 text-[11px] text-[var(--text-muted)]">
            <div className="h-px flex-1 bg-[var(--border-subtle)]" />
            <span>
              {lang === 'fr'
                ? 'ou par e-mail professionnel'
                : 'or use work email & password'}
            </span>
            <div className="h-px flex-1 bg-[var(--border-subtle)]" />
          </div>

          {mode !== 'reset' ? (
            <div className="flex rounded-xl bg-[var(--bg-elevated)] p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setResetSent(false);
                }}
                className={`flex-1 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {t('signIn')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setResetSent(false);
                }}
                className={`flex-1 rounded-lg py-1.5 font-semibold transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {t('createAccount')}
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                {t('resetPasswordTitle')}
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {t('resetPasswordSub')}
              </p>
            </div>
          )}

          {resetSent && (
            <div className="rounded-xl px-3 py-2 text-xs badge-success">
              {t('resetEmailSent')}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  {t('fullName')}
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={lang === 'fr' ? 'Prénom et nom' : 'First and last name'}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                {lang === 'fr'
                  ? 'E-mail professionnel (@vitara.ag ou @sommalife.com)'
                  : 'Work email (@vitara.ag or @sommalife.com)'}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={lang === 'fr' ? 'nom@vitara.ag' : 'name@vitara.ag'}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            {mode !== 'reset' && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    {t('password')}
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setResetSent(false);
                      }}
                      className="text-[11px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      {t('forgotPassword')}
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}

            {error && (
              <div className="rounded-xl px-3 py-2 text-xs badge-danger">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
            >
              {loading
                ? lang === 'fr'
                  ? 'Connexion en cours...'
                  : 'Signing in...'
                : mode === 'reset'
                  ? t('sendResetLink')
                  : mode === 'signin'
                    ? lang === 'fr'
                      ? 'Se connecter par e-mail'
                      : 'Sign in with Email'
                    : lang === 'fr'
                      ? 'Créer un compte vérifié'
                      : 'Create Verified Account'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setResetSent(false);
                }}
                className="w-full text-center text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {t('backToSignIn')}
              </button>
            )}
          </form>
        </div>
      )}

      {process.env.NEXT_PUBLIC_PORTAL_ENV === 'staging' && (
        <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-center">
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {lang === 'fr'
              ? 'Continuer en mode Aperçu'
              : 'Continue in Preview Mode'}
          </button>
        </div>
      )}
    </ModalFrame>
  );
}
