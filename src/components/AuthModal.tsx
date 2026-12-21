'use client';

import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { MailCheck, ShieldCheck, X } from 'lucide-react';
import { extractErrorMessage } from '@/lib/api';
import { firebaseAuth, googleProvider, hasFirebaseConfig } from '@/lib/firebase';
import { LanguageSelect, useLanguage } from './LanguageProvider';
import { ModalFrame } from './ModalFrame';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

const ALLOWED_DOMAINS = ['@vitara.ag', '@sommalife.com'];

function isAllowedWorkEmail(email: string): boolean {
  const lower = email.trim().toLowerCase();
  return ALLOWED_DOMAINS.some((domain) => lower.endsWith(domain));
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const { t, lang } = useLanguage();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  useEffect(() => {
    if (!open) {
      setMode('signin');
      setName('');
      setEmail('');
      setPassword('');
      setError(null);
      setVerificationSent(false);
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
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseAuth) return;
    setError(null);
    setVerificationSent(false);

    const normalizedEmail = email.trim().toLowerCase();

    if (mode === 'signup' && !isAllowedWorkEmail(normalizedEmail)) {
      setError(
        'Self-registration requires a verified @vitara.ag or @sommalife.com work email.'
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
        // Sign out unverified session so portal stays cleanly in Sandbox until verified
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
            // Verification email may have been sent recently (rate-limited)
          }
          await signOut(firebaseAuth);
          setVerificationSent(true);
          return;
        }
        onClose();
      }
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFrame
      open={open}
      onClose={onClose}
      labelledBy="auth-modal-title"
      maxWidthClass="max-w-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold badge-success">
            <ShieldCheck className="h-3.5 w-3.5" />
            Verified Vitara Auth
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
              {lang === 'fr' ? 'Connexion à Vitara' : 'Sign in to Vitara'}
            </h2>
          </div>
          <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
            {t('authSub')}
          </p>
          <div className="mt-3 max-w-[230px]">
            <LanguageSelect />
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign in dialog"
          className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!hasFirebaseConfig ? (
        <div className="mt-4 rounded-xl p-3 text-xs badge-warning">
          Sign-in is unavailable here. Continue using Preview Mode.
        </div>
      ) : verificationSent ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-2xl p-4 text-xs badge-success space-y-2">
            <div className="flex items-center gap-2 font-semibold">
              <MailCheck className="h-4 w-4 shrink-0" />
              Verification email sent to {email.trim()}
            </div>
            <p className="leading-relaxed">
              Click the verification link in your inbox, then sign in again to
              open your live team workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-full bg-[var(--pill-active-bg)] px-4 py-2.5 text-xs font-semibold text-[var(--pill-active-text)] cursor-pointer"
          >
            Done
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
            <span>or use work email &amp; password</span>
            <div className="h-px flex-1 bg-[var(--border-subtle)]" />
          </div>

          <div className="flex rounded-xl bg-[var(--bg-elevated)] p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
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

          <form onSubmit={handleEmailSubmit} className="space-y-3">
            {mode === 'signup' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                  Full name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mohammed Yussif"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Work email (@vitara.ag or @sommalife.com)
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@vitara.ag"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                Password
              </label>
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
                ? 'Authenticating...'
                : mode === 'signin'
                  ? 'Sign in with Email'
                  : 'Create Verified Account'}
            </button>
          </form>
        </div>
      )}

      <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-center">
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          Continue in Preview Mode
        </button>
      </div>
    </ModalFrame>
  );
}
