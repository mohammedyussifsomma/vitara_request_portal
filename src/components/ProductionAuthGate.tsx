'use client';

import { useState } from 'react';
import {
  Lock,
  MailCheck,
  ShieldCheck,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { formatAuthError } from '@/domain/validation';
import { firebaseAuth, googleProvider, hasFirebaseConfig } from '@/lib/firebase';
import { LanguageSelect, useLanguage } from './LanguageProvider';
import { useTheme } from './ThemeProvider';

interface ProductionAuthGateProps {
  errorBanner: string | null;
  onClearError?: () => void;
}

const ALLOWED_DOMAINS = ['@vitara.ag', '@sommalife.com'];

function isAllowedWorkEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return ALLOWED_DOMAINS.some((domain) => lower.endsWith(domain));
}

export function ProductionAuthGate({
  errorBanner,
  onClearError,
}: ProductionAuthGateProps) {
  const { theme } = useTheme();
  const { t, lang } = useLanguage();
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const displayError = error || errorBanner;

  const handleGoogle = async () => {
    if (!firebaseAuth) return;
    setLoading(true);
    setError(null);
    onClearError?.();
    try {
      await signInWithPopup(firebaseAuth, googleProvider);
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
    onClearError?.();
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
          : 'Registration requires a verified @vitara.ag or @sommalife.com email.'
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
        }
      }
    } catch (err) {
      const msg = formatAuthError(err, lang);
      if (msg) setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-page)] px-4 py-10 text-[var(--text-primary)]">
      <div className="w-full max-w-md space-y-6 rounded-3xl surface-card p-6 sm:p-8">
        <div className="flex justify-center">
          <LanguageSelect className="w-full max-w-[240px]" />
        </div>

        <div className="space-y-3 text-center">
          <div className="mx-auto flex items-center justify-center gap-2.5">
            <img
              src="/brand/vitara-app-icon.png"
              alt="Vitara"
              className="h-9 w-9 rounded-xl"
            />
            <img
              src={
                theme === 'vitara-light'
                  ? '/brand/vitara-wordmark-green.png'
                  : '/brand/vitara-wordmark-light.png'
              }
              alt="VITARA"
              className="h-4 w-auto object-contain"
            />
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-success">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('authProdBadge')}
          </div>

          <h1 className="font-serif-editorial text-2xl font-medium tracking-tight text-[var(--text-primary)]">
            {t('authTitle')}
          </h1>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {t('authSub')}
          </p>
        </div>

        {!hasFirebaseConfig ? (
          <div className="rounded-2xl p-3.5 text-xs badge-warning">
            {lang === 'fr'
              ? 'La connexion n’est pas disponible dans cet aperçu.'
              : 'Sign-in is not available in this preview.'}
          </div>
        ) : verificationSent ? (
          <div className="space-y-3 rounded-2xl p-4 text-xs badge-success">
            <div className="flex items-center gap-2 font-semibold">
              <MailCheck className="h-4 w-4 shrink-0" />
              {t('verifySentTitle')}: {email.trim()}
            </div>
            <p className="leading-relaxed">{t('verifySentBody')}</p>
            <button
              type="button"
              onClick={() => setVerificationSent(false)}
              className="w-full rounded-full bg-[var(--pill-active-bg)] px-4 py-2 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
            >
              {t('backToSignIn')}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {displayError && (
              <div className="rounded-2xl px-3.5 py-2.5 text-xs badge-danger">
                {displayError}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogle}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[var(--pill-active-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--pill-active-text)] transition-opacity hover:opacity-90 disabled:opacity-50 btn-tactile cursor-pointer"
            >
              {loading ? t('connecting') : t('continueGoogle')}
            </button>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setShowEmailForm((v) => !v);
                  setError(null);
                }}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {showEmailForm ? t('hideEmailForm') : t('useWorkEmail')}
              </button>
            </div>

            {showEmailForm && (
              <form
                onSubmit={handleEmailSubmit}
                className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
              >
                {mode !== 'reset' ? (
                  <div className="flex rounded-xl bg-[var(--bg-elevated)] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setError(null);
                        setResetSent(false);
                      }}
                      className={`flex-1 rounded-lg py-1.5 font-semibold cursor-pointer ${
                        mode === 'signin'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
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
                      className={`flex-1 rounded-lg py-1.5 font-semibold cursor-pointer ${
                        mode === 'signup'
                          ? 'bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {t('createAccount')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <h2 className="text-xs font-semibold text-[var(--text-primary)]">
                      {t('resetPasswordTitle')}
                    </h2>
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

                {mode === 'signup' && (
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('fullName')}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                )}
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={lang === 'fr' ? 'nom@vitara.ag' : 'name@vitara.ag'}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                {mode !== 'reset' && (
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={t('password')}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                  />
                )}

                {mode === 'signin' && (
                  <div className="flex justify-end">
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
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
                >
                  {loading
                    ? t('connecting')
                    : mode === 'reset'
                      ? t('sendResetLink')
                      : mode === 'signin'
                        ? t('signIn')
                        : t('createAccount')}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      setError(null);
                      setResetSent(false);
                    }}
                    className="w-full text-center text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    {t('backToSignIn')}
                  </button>
                )}
              </form>
            )}
          </div>
        )}

        <div className="flex items-center justify-center border-t border-[var(--border-subtle)] pt-4 text-[11px] text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3 w-3" />
            {t('protectedWorkspace')}
          </span>
        </div>
      </div>
    </div>
  );
}
