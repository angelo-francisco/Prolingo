import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Cloud, Trophy } from 'lucide-react';
import { OwlMascot } from '@/src/components/ui/OwlMascot';
import { Button } from '@/src/components/ui/Button';
import { APP_CONFIG } from '@/src/config/env';
import { ROUTES } from '@/src/types/navigation';
import { repositories } from '@/src/services/repositories';
import { useAuthStore } from '@/src/stores/authStore';
import { useUiStore } from '@/src/stores/uiStore';

const HIGHLIGHTS = [
  {
    icon: CheckCircle2,
    text: '15 níveis interativos de Prolog em 3 capítulos',
  },
  {
    icon: Trophy,
    text: 'Ligas semanais justas e sem rankings geográficos',
  },
  {
    icon: Cloud,
    text: 'Progresso e ofensiva guardados automaticamente na nuvem',
  },
] as const;

function getGoogleAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'A janela do Google foi fechada antes de concluir o início de sessão.';
  }
  if (code === 'auth/popup-blocked') {
    return 'O navegador bloqueou a janela popup. Permite popups para continuar.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'Este domínio ainda não está autorizado no Firebase Authentication.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Não foi possível iniciar sessão com o Google. Tenta novamente.';
}

export function LoginPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const showToast = useUiStore((s) => s.showToast);

  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setSubmitting(true);
    setAuthError(null);
    try {
      const { session, user } = await repositories.auth.loginWithProvider('google');
      setSession(session);
      showToast(
        `Bem-vindo, ${user.displayName.split(' ')[0]}!`,
        'success',
        true
      );
      navigate(user.onboardingCompleted ? ROUTES.map : ROUTES.onboarding, { replace: true });
    } catch (error) {
      const msg = getGoogleAuthErrorMessage(error);
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="env-auth min-h-screen relative overflow-hidden flex flex-col items-center justify-center p-6">
      {/* Subtle decorative cloud & sparkle accents matching Stitch design */}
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

      <main className="relative z-10 max-w-md w-full flex flex-col items-center text-center gap-7">
        {/* Owl Logo + Wordmark */}
        <div className="flex flex-col items-center gap-4">
          <div className="w-28 h-28 rounded-full bg-surface-butter p-2 shadow-float animate-float-slow flex items-center justify-center">
            <OwlMascot size="xl" className="w-full h-full" />
          </div>
          <span className="font-display text-5xl font-bold text-primary tracking-tight">
            {APP_CONFIG.appName}
          </span>
        </div>

        {/* Heading & Tagline */}
        <div className="flex flex-col items-center gap-2">
          <h1 className="font-display text-3xl font-semibold text-ink text-balance">
            {APP_CONFIG.tagline}
          </h1>
          <p className="text-base font-medium text-muted text-pretty max-w-sm">
            Domina lógica declarativa e Prolog através de desafios rápidos, missões e ligas semanais.
          </p>
        </div>

        {/* Minimalist Value Highlights */}
        <ul className="w-full bg-surface/90 backdrop-blur-sm rounded-3xl shadow-soft px-5 py-4 flex flex-col gap-3 text-left">
          {HIGHLIGHTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm font-semibold text-ink">
              <span className="w-8 h-8 rounded-full bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </span>
              <span>{text}</span>
            </li>
          ))}
        </ul>

        {/* Real Firebase Google Sign-In CTA */}
        <div className="w-full flex flex-col gap-3">
          <Button
            variant="surface"
            size="lg"
            fullWidth
            disabled={submitting}
            onClick={() => void handleGoogleLogin()}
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
            {submitting ? 'A iniciar sessão...' : 'Continuar com o Google'}
          </Button>

          {authError && (
            <p className="text-xs font-bold text-error bg-error-soft rounded-2xl px-4 py-2.5">
              {authError}
            </p>
          )}
        </div>

        <p className="text-[11px] font-semibold text-muted/80 max-w-xs">
          A tua conta e progresso são sincronizados de forma segura com Firebase Authentication e Firestore.
        </p>
      </main>
    </div>
  );
}
