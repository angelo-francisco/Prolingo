import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { LOGIN_OWL_MOODS, PrologOwl, getNextMoodIndex } from '@/src/lib/prolog-owl';
import { playSound } from '@/src/lib/soundEffects';
import { Button } from '@/src/components/ui/Button';
import { APP_CONFIG } from '@/src/config/env';
import { ROUTES } from '@/src/types/navigation';
import { repositories } from '@/src/services/repositories';
import { useAuthStore } from '@/src/stores/authStore';
import { useUiStore } from '@/src/stores/uiStore';

type AuthProviderId = 'google' | 'github' | 'microsoft';

const PROVIDER_DISPLAY: Record<
  AuthProviderId,
  { article: string; possessive: string; name: string }
> = {
  google: { article: 'o Google', possessive: 'do Google', name: 'Google' },
  github: { article: 'o GitHub', possessive: 'do GitHub', name: 'GitHub' },
  microsoft: { article: 'a Microsoft', possessive: 'da Microsoft', name: 'Microsoft' },
};

function getAuthErrorMessage(error: unknown, provider: AuthProviderId): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';
  const labels = PROVIDER_DISPLAY[provider];

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return `A janela ${labels.possessive} foi fechada antes de concluir o início de sessão.`;
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela popup. Permite popups para continuar.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Este domínio ainda não está autorizado no Firebase Authentication.';
  }
  if (code === 'auth/operation-not-allowed') {
    return `O início de sessão com ${labels.article} ainda não está ativado no Firebase Console.`;
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'Já existe uma conta com este email ligada a outro método de início de sessão.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return `Não foi possível iniciar sessão com ${labels.article}. Tenta novamente.`;
}

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const showToast = useUiStore((s) => s.showToast);

  const [submittingProvider, setSubmittingProvider] = useState<AuthProviderId | null>(null);
  const [showOtherMethods, setShowOtherMethods] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [moodIndex, setMoodIndex] = useState(0);

  const isSubmitting = submittingProvider !== null;
  const activeMood = LOGIN_OWL_MOODS[moodIndex];

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMoodIndex((prev) => getNextMoodIndex(prev, LOGIN_OWL_MOODS.length));
    }, 3800);
    return () => window.clearInterval(timer);
  }, []);

  function handleOwlClick() {
    setMoodIndex((prev) => getNextMoodIndex(prev, LOGIN_OWL_MOODS.length));
    playSound('owl_chirp');
  }

  async function handleProviderLogin(provider: AuthProviderId) {
    setSubmittingProvider(provider);
    setAuthError(null);
    try {
      const { session, user } = await repositories.auth.loginWithProvider(provider);
      setSession(session);
      showToast(`Bem-vindo, ${user.displayName.split(' ')[0]}!`, 'success', true);
      navigate(user.onboardingCompleted ? ROUTES.map : ROUTES.onboarding, { replace: true });
    } catch (error) {
      const msg = getAuthErrorMessage(error, provider);
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmittingProvider(null);
    }
  }

  return (
    <div className="env-auth min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-6">
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
        <svg
          className="absolute top-12 left-10 w-28 h-16 opacity-80 animate-float-slow"
          viewBox="0 0 160 80"
          fill="none"
        >
          <path
            d="M32 64h96c15.5 0 28-11 28-24.5S143.5 15 128 15c-3 0-6 .5-8.8 1.4C113.5 6.6 102.5 0 90 0 72.3 0 58 13.4 58 30c0 1.4.1 2.8.3 4.2C54.6 32.8 50.4 32 46 32c-16.6 0-30 12.1-30 27 0 1.8.2 3.4.5 5H32z"
            fill="#FFFFFF"
          />
        </svg>
        <svg className="absolute top-28 right-16 w-6 h-6 opacity-80" viewBox="0 0 24 24" fill="#FBBF24">
          <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z" />
        </svg>
        <svg className="absolute bottom-24 left-1/4 w-7 h-7 opacity-70" viewBox="0 0 24 24" fill="#FB923C">
          <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2z" />
        </svg>
      </div>

      <main className="relative z-10 max-w-sm w-full flex flex-col items-center text-center gap-7">
        {/* Animated Inspector Owl + Wordmark */}
        <div className="flex flex-col items-center gap-2">
          <PrologOwl
            state={activeMood.state}
            size={140}
            speed={activeMood.state === 'walk' ? 1.15 : 0.9}
            message={activeMood.message}
            onClick={handleOwlClick}
          />
          <Link
            to={ROUTES.home}
            className="font-display text-5xl font-bold text-primary tracking-tight hover:opacity-90 transition-opacity"
          >
            {APP_CONFIG.appName}
          </Link>
          <h1 className="font-display text-2xl font-semibold text-ink text-balance mt-1">
            {APP_CONFIG.tagline}
          </h1>
        </div>

        {/* Sign-In Methods */}
        <div className="w-full flex flex-col gap-3">
          <Button
            variant="surface"
            size="lg"
            fullWidth
            disabled={isSubmitting}
            onClick={() => void handleProviderLogin('google')}
            className="ring-1 ring-border-hairline hover:ring-primary/40"
          >
            <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            {submittingProvider === 'google' ? 'A iniciar sessão...' : 'Continuar com o Google'}
          </Button>

          <Button
            variant="ghost"
            size="lg"
            fullWidth
            disabled
            aria-label="Continuar com a Apple (Indisponível)"
            className="bg-surface-subtle/80 ring-1 ring-border-hairline text-muted/85"
          >
            <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M16.365 12.66c-.022-2.238 1.829-3.314 1.912-3.368-1.041-1.522-2.662-1.73-3.237-1.754-1.377-.14-2.688.811-3.386.811-.699 0-1.778-.792-2.922-.77-1.503.022-2.888.875-3.662 2.22-1.56 2.707-.399 6.716 1.122 8.913.744 1.076 1.63 2.285 2.796 2.242 1.122-.045 1.547-.725 2.905-.725 1.358 0 1.741.725 2.927.702 1.209-.022 1.976-1.099 2.715-2.177.856-1.25 1.208-2.46 1.229-2.523-.027-.011-2.357-.904-2.379-3.571zM14.132 6.082c.619-.75 1.036-1.792.922-2.832-.892.036-1.972.594-2.612 1.344-.573.663-1.075 1.725-.94 2.745.995.077 2.011-.507 2.63-1.257z" />
            </svg>
            <span>Continuar com a Apple</span>
            <span className="text-xs font-semibold text-muted/75">· Indisponível</span>
          </Button>

          <button
            type="button"
            aria-expanded={showOtherMethods}
            onClick={() => setShowOtherMethods((prev) => !prev)}
            className="mt-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-2xl text-sm font-bold text-muted hover:text-ink hover:bg-surface/70 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          >
            <span>{showOtherMethods ? 'Ocultar outros métodos' : 'Ver outros métodos'}</span>
            {showOtherMethods ? (
              <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
          </button>

          {showOtherMethods && (
            <div className="flex flex-col gap-3 animate-pop-in">
              <Button
                variant="dark"
                size="lg"
                fullWidth
                disabled={isSubmitting}
                onClick={() => void handleProviderLogin('github')}
              >
                <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                  />
                </svg>
                {submittingProvider === 'github' ? 'A iniciar sessão...' : 'Continuar com o GitHub'}
              </Button>

              <Button
                variant="surface"
                size="lg"
                fullWidth
                disabled={isSubmitting}
                onClick={() => void handleProviderLogin('microsoft')}
                className="ring-1 ring-border-hairline hover:ring-primary/40"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="2" y="2" width="9.5" height="9.5" fill="#F25022" />
                  <rect x="12.5" y="2" width="9.5" height="9.5" fill="#7FBA00" />
                  <rect x="2" y="12.5" width="9.5" height="9.5" fill="#00A4EF" />
                  <rect x="12.5" y="12.5" width="9.5" height="9.5" fill="#FFB900" />
                </svg>
                {submittingProvider === 'microsoft'
                  ? 'A iniciar sessão...'
                  : 'Continuar com a Microsoft'}
              </Button>
            </div>
          )}

          {authError && (
            <p className="text-xs font-bold text-error bg-error-soft rounded-2xl px-4 py-2.5">
              {authError}
            </p>
          )}
        </div>

        <footer className="text-xs font-semibold text-muted/85">
          Prolingo by{' '}
          <a
            href="https://github.com/angelo-francisco"
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-ink underline decoration-primary/40 underline-offset-2 hover:text-primary transition-colors"
          >
            Ângelo Francisco
          </a>
          . &copy; 2026
        </footer>
      </main>
    </div>
  );
}
